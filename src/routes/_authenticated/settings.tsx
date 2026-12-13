import { BrowserNotificationSettings } from "@/components/browser-notifications";
import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useProfile, useSaveAccountSettings, type Profile } from "@/lib/db";
import { appearanceIssues, defaultTheme, useWorkspaceAppearance } from "@/lib/theme";
import {
  clearPendingSettings,
  fieldDefaults,
  queueSettings,
  readPendingSettings,
  settingsFields,
  settingsPatch,
  type SettingsFields,
} from "@/lib/account-settings";
import { AppearanceSettings } from "@/components/appearance-settings";
import { HelpHint } from "@/components/help-hint";
import { useScrollToLoadedSection } from "@/hooks/use-scroll-to-loaded-section";
import { PRIORITIES } from "@/lib/task-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QueryState } from "@/components/query-state";

export const Route = createFileRoute("/_authenticated/settings")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Settings — Pace" },
      { name: "description", content: "Profile, theme and task defaults." },
      { property: "og:title", content: "Settings — Pace" },
      { property: "og:description", content: "Profile, theme and task defaults." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const zones =
  typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("timeZone")
    : [
        "UTC",
        "America/Denver",
        "America/Los_Angeles",
        "America/Chicago",
        "America/New_York",
        "Europe/London",
        "Asia/Kolkata",
      ];

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function SettingsPage() {
  const profileQuery = useProfile();
  const { data: profile } = profileQuery;
  useScrollToLoadedSection(profileQuery.isLoading);
  if (profileQuery.isLoading) return <QueryState loading loadingLabel="Loading your settings…" />;
  if (profileQuery.error)
    return <QueryState error={profileQuery.error} onRetry={() => void profileQuery.refetch()} />;
  if (!profile)
    return (
      <QueryState
        error={new Error("Your profile is unavailable. Please sign in again.")}
        onRetry={() => void profileQuery.refetch()}
      />
    );
  return <AccountSettings key={profile.id} profile={profile} />;
}

function AccountSettings({ profile }: { profile: Profile }) {
  const { draft, saved, setDraft, systemDark, saveBeforeSignOut } = useWorkspaceAppearance();
  const save = useSaveAccountSettings();
  const [fields, setFields] = useState<Partial<SettingsFields>>({});
  const [appearanceRevision, setAppearanceRevision] = useState(0);
  const f = { ...settingsFields(profile), ...fields };
  const set = (key: keyof SettingsFields) => (event: { target: { value: string } }) =>
    setFields((current) => ({ ...current, [key]: event.target.value }));
  const appearance = draft && JSON.stringify(draft) !== JSON.stringify(saved) ? draft : null;
  const contrastError = appearance && appearanceIssues(appearance, systemDark).length > 0;
  const patch = settingsPatch(profile, fields, contrastError ? null : appearance);
  const dirty = Object.keys(patch).length > 0 || !!contrastError;
  const current = useRef({ patch, dirty, contrastError });
  useLayoutEffect(() => {
    current.current = { patch, dirty, contrastError };
  });
  const [notice, setNotice] = useState<{ message: string; error: boolean }>();
  const inFlight = useRef<Promise<boolean> | null>(null);
  const { mutateAsync } = save;
  const userId = profile.id;

  const apply = useCallback(
    (change = current.current): Promise<boolean> => {
      if (inFlight.current) return inFlight.current;
      if (!change.dirty) return Promise.resolve(true);
      if (change.contrastError) {
        toast.error("Fix the color contrast or restore your saved settings before leaving.");
        return Promise.resolve(false);
      }
      const queued = readPendingSettings(userId);
      const operation = mutateAsync({ userId, patch: { ...queued?.patch, ...change.patch } })
        .then(() => {
          if (queued) clearPendingSettings(userId, queued.id);
          current.current = { patch: {}, dirty: false, contrastError: false };
          setFields({});
          setDraft(null);
          setNotice({ message: "Settings saved to your account.", error: false });
          return true;
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : "Pace couldn’t save these settings.";
          setNotice({ message, error: true });
          toast.error(message);
          return false;
        })
        .finally(() => {
          inFlight.current = null;
        });
      inFlight.current = operation;
      return operation;
    },
    [mutateAsync, setDraft, userId],
  );

  useBlocker({
    shouldBlockFn: async ({ current: from, next }) => {
      if (from.pathname === next.pathname || !current.current.dirty) return false;
      const saved = await apply();
      if (saved) toast.success("Settings saved");
      return !saved;
    },
    enableBeforeUnload: false,
  });

  useLayoutEffect(() => {
    saveBeforeSignOut.current = apply;
    const onPageHide = () => {
      const { patch } = current.current;
      if (Object.keys(patch).length) queueSettings(userId, patch);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      saveBeforeSignOut.current = null;
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [apply, saveBeforeSignOut, userId]);

  function restore(defaults: boolean) {
    clearPendingSettings(userId);
    setAppearanceRevision((revision) => revision + 1);
    if (!defaults) {
      setFields({});
      setDraft(null);
      setNotice({ message: "Restored your last saved settings.", error: false });
      return;
    }
    const defaultsFields = { ...fieldDefaults, display_name: f.display_name, school: f.school };
    const defaultsPatch = settingsPatch(profile, defaultsFields, defaultTheme);
    setFields(defaultsFields);
    setDraft(defaultTheme);
    void apply({ patch: defaultsPatch, dirty: true, contrastError: false });
  }

  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      toast.success("Pace was added to your device");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function installPace() {
    if (!installPrompt || installing) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstallPrompt(null);
    } catch {
      toast.error("Pace couldn't open the install prompt. Use your browser menu instead.");
    } finally {
      setInstalling(false);
    }
  }

  // Keep a saved legacy time-zone alias selectable.
  const timezoneOptions = [...new Set(["UTC", ...zones, profile.timezone])].filter(Boolean).sort();

  return (
    <div className="max-w-2xl">
      <div className="page-intro mb-8 border-b border-border/70 pb-6">
        <div>
          <h1 className="text-5xl font-semibold">
            Settings<span className="text-primary">.</span>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Shape your workspace around the way you study.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/updates">Updates</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/feedback">Send feedback or report a bug</Link>
          </Button>
        </div>
      </div>
      <div className="sticky top-0 z-10 mb-6 grid gap-2 border-b border-border bg-background py-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => void apply()}
            disabled={!dirty || !!contrastError || save.isPending}
          >
            {save.isPending ? "Saving…" : "Save now"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => restore(false)}
          >
            Restore last saved
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => restore(true)}
          >
            Reset to defaults
          </Button>
          <div className="self-center">
            <HelpHint label="saving and resetting settings">
              Pace saves valid changes when you leave Settings. Restore last saved discards the
              current edits. Reset to defaults saves the original preferences and keeps your name
              and school.
            </HelpHint>
          </div>
        </div>
        <p role={notice?.error ? "alert" : "status"} className="text-sm text-muted-foreground">
          {save.isPending
            ? "Saving your settings…"
            : dirty && !notice?.error
              ? "Unsaved changes. Pace saves them when you leave Settings."
              : (notice?.message ?? "Your settings save automatically when you leave this page.")}
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void apply();
        }}
      >
        <button type="submit" hidden />
        <fieldset disabled={save.isPending} className="space-y-6">
          <AppearanceSettings key={appearanceRevision} />
          <Card title="Profile">
            <Row label="Display name">
              <Input
                aria-label="Display name"
                value={f.display_name}
                onChange={set("display_name")}
              />
            </Row>
            <Row label="School">
              <Input aria-label="School" value={f.school} onChange={set("school")} />
            </Row>
            <Row
              label="Time zone"
              help="Pace uses this time zone for deadlines, Today, and the planner."
            >
              <Select
                value={f.timezone}
                onValueChange={(value) => setFields((p) => ({ ...p, timezone: value }))}
              >
                <SelectTrigger aria-label="Time zone" className={sel}>
                  <SelectValue placeholder="Choose a time zone" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {timezoneOptions.map((z) => (
                    <SelectItem key={z} value={z}>
                      {z.replaceAll("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </Card>
          <Card title="Calendar defaults">
            <Row label="Week starts on">
              <Select
                value={f.week_starts_on}
                onValueChange={(value) => setFields((p) => ({ ...p, week_starts_on: value }))}
              >
                <SelectTrigger aria-label="Week starts on" className={sel}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Monday</SelectItem>
                  <SelectItem value="0">Sunday</SelectItem>
                </SelectContent>
              </Select>
            </Row>
          </Card>
          <Card id="install-pace" title="Install Pace on your phone">
            <p className="text-sm text-muted-foreground">
              Add Pace to your home screen for a full-screen app experience and faster access to
              task capture. Sign in with the same account you use on the web.
            </p>
            {isInstalled ? (
              <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm font-medium">
                Pace is installed on this device.
              </p>
            ) : installPrompt ? (
              <Button
                type="button"
                onClick={installPace}
                disabled={installing}
                className="w-full sm:w-auto"
              >
                {installing ? "Opening install prompt…" : "Install Pace"}
              </Button>
            ) : null}
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-sm font-medium">iPhone or iPad</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>
                  Open{" "}
                  <a
                    className="font-medium text-foreground underline underline-offset-4"
                    href="https://paces.lovable.app"
                  >
                    paces.lovable.app
                  </a>{" "}
                  in Safari.
                </li>
                <li>Tap Share, then Add to Home Screen.</li>
                <li>Leave “Open as Web App” enabled, then tap Add.</li>
              </ol>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-sm font-medium">Android</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Open Pace in Chrome.</li>
                <li>Open the browser menu and choose Install app (or Add to Home screen).</li>
                <li>Confirm the installation.</li>
              </ol>
            </div>
            <p className="text-xs text-muted-foreground">
              Pace uses the same online account and data as the website. Offline task creation and
              native app-store distribution are not enabled yet.
            </p>
          </Card>
          <Card id="browser-notifications" title="Browser notifications">
            <BrowserNotificationSettings profileId={profile.id} />
          </Card>
          <Card id="focus-defaults" title="Focus defaults">
            <Row label="Focus session">
              <Input
                aria-label="Focus session minutes"
                type="number"
                min={5}
                max={180}
                value={f.focus_minutes}
                onChange={set("focus_minutes")}
              />
            </Row>
            <Row label="Short break">
              <Input
                aria-label="Short break minutes"
                type="number"
                min={1}
                max={60}
                value={f.short_break_minutes}
                onChange={set("short_break_minutes")}
              />
            </Row>
            <Row label="Long break">
              <Input
                aria-label="Long break minutes"
                type="number"
                min={1}
                max={60}
                value={f.long_break_minutes}
                onChange={set("long_break_minutes")}
              />
            </Row>
            <Row
              label="Sessions before a long break"
              help="After this many completed focus sessions in a day, Pace suggests taking a long break."
            >
              <Input
                aria-label="Sessions before a long break"
                type="number"
                min={2}
                max={12}
                value={f.long_break_every}
                onChange={set("long_break_every")}
              />
            </Row>
          </Card>
          <Card id="task-defaults" title="Task defaults">
            <Row label="Default task view">
              <Select
                value={f.default_task_view}
                onValueChange={(value) => setFields((p) => ({ ...p, default_task_view: value }))}
              >
                <SelectTrigger aria-label="Default task view" className={sel}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="list">List</SelectItem>
                  <SelectItem value="board">Board</SelectItem>
                  <SelectItem value="calendar">Calendar</SelectItem>
                </SelectContent>
              </Select>
            </Row>
            <Row label="Default priority">
              <Select
                value={f.default_priority}
                onValueChange={(value) => setFields((p) => ({ ...p, default_priority: value }))}
              >
                <SelectTrigger aria-label="Default priority" className={sel}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p} className="capitalize">
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
            <Row
              label="Default estimate (min)"
              help="Pace uses this many minutes when a task has no estimate, so it can still count toward your workload."
            >
              <Input
                type="number"
                min={5}
                max={600}
                aria-label="Default estimate (min)"
                value={f.default_duration_minutes}
                onChange={set("default_duration_minutes")}
              />
            </Row>
          </Card>
        </fieldset>
      </form>

      <Card title="Study workspace" className="mt-6">
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/study">Study tools</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/spaces">Study spaces</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/calendar">Calendar import and export</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Card({
  id,
  title,
  children,
  className,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      className={`pace-panel scroll-mt-36 rounded-2xl border border-border bg-card p-5 shadow-card ${className ?? ""}`}
    >
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-center gap-1.5 sm:grid-cols-[180px_1fr]">
      <div className="flex items-center gap-1">
        <Label className="text-sm text-muted-foreground">{label}</Label>
        {help && <HelpHint label={label}>{help}</HelpHint>}
      </div>
      {children}
    </div>
  );
}
