import {
  browserSupportsPush,
  currentPushSubscription,
  disableWebPush,
  enableWebPush,
  reminderWorkerStatus,
} from "@/lib/web-push";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HelpHint } from "@/components/help-hint";
import { useQuery } from "@tanstack/react-query";
import { focusStorageKey, focusChanged, readFocusTimer } from "@/lib/focus-timer";
import { playFocusChime } from "@/lib/focus-chime";
import {
  notificationSettingsQuery,
  tasksQuery,
  useSaveNotificationSettings,
  type NotificationSettingsPatch,
} from "@/lib/db";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { dateKeyInTimeZone, uniqueDeadlineTasks } from "@/lib/task-utils";
import {
  notificationStatus,
  notifyFocusOnce,
  notifyPace,
  remindOncePerDay,
  remindersEnabled,
  setRemindersEnabled,
} from "@/lib/browser-notifications";

export function DeadlineNotifications({
  profileId,
  timeZone,
}: {
  profileId: string;
  timeZone: string;
}) {
  const [enabled, setEnabled] = useState(false);
  const { data: tasks } = useQuery({ ...tasksQuery, enabled });
  useEffect(() => {
    const sync = () =>
      setEnabled(remindersEnabled(profileId) && notificationStatus() === "granted");
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("pace-reminders-changed", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pace-reminders-changed", sync);
    };
  }, [profileId]);

  useEffect(() => {
    const key = focusStorageKey(profileId);
    let timeout: number | undefined;
    const check = () => {
      window.clearTimeout(timeout);
      try {
        const timer = readFocusTimer(localStorage.getItem(key));
        if (!timer || timer.pausedRemainingMs !== null) return;
        const delay = timer.endsAt - Date.now();
        if (delay > 0) {
          timeout = window.setTimeout(check, Math.min(delay, 2_147_483_647));
        } else if (delay >= -43_200_000) {
          playFocusChime(profileId, timer);
          if (enabled) notifyFocusOnce(profileId, timer.startedAt, timer.kind);
        }
      } catch {
        /* Browser storage is optional. */
      }
    };
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) check();
    };
    check();
    window.addEventListener(focusChanged, check);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(focusChanged, check);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, profileId]);

  useEffect(() => {
    if (!enabled || !tasks) return;
    let lastDay = "";
    let count = 0;
    const check = () => {
      if (!remindersEnabled(profileId)) return;
      const day = dateKeyInTimeZone(new Date(), timeZone);
      if (lastDay !== day) {
        lastDay = day;
        count = uniqueDeadlineTasks(tasks).filter(
          (task) =>
            task.status !== "done" &&
            task.due_at &&
            dateKeyInTimeZone(new Date(task.due_at), timeZone) === day,
        ).length;
      }
      remindOncePerDay(profileId, day, count);
    };
    check();
    const interval = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, profileId, timeZone, tasks]);

  return null;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const hourLabel = (hour: number) => {
  const suffix = hour < 12 ? "AM" : "PM";
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:00 ${suffix}`;
};

// Matches the column defaults in 0019_background_reminders.sql, so the panel
// reads correctly before the account has saved anything.
const DEFAULTS: Required<Omit<NotificationSettingsPatch, "updated_at">> = {
  digest_enabled: true,
  digest_hour: 7,
  planned_enabled: true,
  planned_hour: 17,
  due_enabled: true,
  email_fallback: false,
};

function Toggle({
  title,
  detail,
  checked,
  onChange,
}: {
  title: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-label={title}
        className="mt-0.5 shrink-0"
      />
    </div>
  );
}

function checkedLabel(iso: string | null) {
  if (!iso) return "The scheduled check has not run yet.";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes)) return "The scheduled check has not run yet.";
  if (minutes < 2) return "Scheduled check ran just now.";
  if (minutes < 60) return `Scheduled check ran ${minutes} minutes ago.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Scheduled check ran ${hours} hour${hours === 1 ? "" : "s"} ago.`;
  return "The scheduled check has not run today.";
}

function BackgroundReminders({ profileId }: { profileId: string }) {
  const [key, setKey] = useState<string | null>();
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: stored } = useQuery(notificationSettingsQuery);
  const save = useSaveNotificationSettings();
  const settings = { ...DEFAULTS, ...(stored ?? {}) };
  const supported = browserSupportsPush();

  useEffect(() => {
    let mounted = true;
    if (supported)
      void Promise.all([reminderWorkerStatus(), currentPushSubscription()])
        .then(([status, subscription]) => {
          if (mounted) {
            setKey(status.publicKey);
            setLastRunAt(status.lastRunAt);
            setActive(Boolean(subscription));
          }
        })
        .catch(() => {
          if (mounted) setKey(null);
        });
    return () => {
      mounted = false;
    };
  }, [supported]);

  const update = (patch: NotificationSettingsPatch) => save.mutate({ userId: profileId, patch });

  async function toggle() {
    if (busy || (!active && !key)) return;
    setBusy(true);
    try {
      if (active) {
        await disableWebPush();
        setActive(false);
        if (settings.email_fallback) update({ email_fallback: false });
        toast.success("Background reminders turned off on this device");
      } else if (key) {
        await enableWebPush(key);
        setActive(true);
        // Email is the fallback for devices that drop the subscription.
        if (!settings.email_fallback) update({ email_fallback: true });
        toast.success("Background reminders on — email is your backup");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t update background reminders.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;
  return (
    <div className="space-y-3 border-t border-border pt-3">
      <div className="flex items-center gap-1">
        <p className="text-sm font-medium">Reminders when Pace is closed</p>
        <HelpHint label="background reminders">
          A scheduled job sends these, so the browser tab can be shut. Turn them on for each device
          you want notified. On an iPhone or iPad, open Pace from your home screen first.
        </HelpHint>
      </div>
      <p className="text-xs text-muted-foreground">
        Signing out turns off background reminders on this device. Your digest hour follows the
        timezone in your profile.
      </p>
      {key === null && !active ? (
        <p className="text-xs text-muted-foreground">
          Background delivery is awaiting setup for this deployment.
        </p>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || (!key && !active)}
          onClick={() => void toggle()}
        >
          {active ? "Turn off on this device" : "Enable on this device"}
        </Button>
      )}
      {active && (
        <div className="space-y-4 pt-1">
          <p className="text-xs text-muted-foreground">
            {lastRunAt === null
              ? "The scheduled check has not run yet — see docs/background-reminders.md to start it."
              : checkedLabel(lastRunAt)}
          </p>
          <Toggle
            title="Morning digest"
            detail="Today’s plan, deadlines today and anything overdue."
            checked={settings.digest_enabled}
            onChange={(checked) => update({ digest_enabled: checked })}
          />
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-medium">Digest hour</p>
            <Select
              value={String(settings.digest_hour)}
              onValueChange={(value) => update({ digest_hour: Number(value) })}
            >
              <SelectTrigger className="w-32" aria-label="Digest hour">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((hour) => (
                  <SelectItem key={hour} value={String(hour)}>
                    {hourLabel(hour)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Toggle
            title="Afternoon plan check"
            detail="One nudge listing what is still planned for today."
            checked={settings.planned_enabled}
            onChange={(checked) => update({ planned_enabled: checked })}
          />
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-medium">Plan check hour</p>
            <Select
              value={String(settings.planned_hour)}
              onValueChange={(value) => update({ planned_hour: Number(value) })}
            >
              <SelectTrigger className="w-32" aria-label="Plan check hour">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((hour) => (
                  <SelectItem key={hour} value={String(hour)}>
                    {hourLabel(hour)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Toggle
            title="Deadline warnings"
            detail="One alert per task when its deadline is inside the next 24 hours."
            checked={settings.due_enabled}
            onChange={(checked) => update({ due_enabled: checked })}
          />
          <Toggle
            title="Email me as a backup"
            detail="If no device can be reached, send the same reminder to your account email."
            checked={settings.email_fallback}
            onChange={(checked) => update({ email_fallback: checked })}
          />
        </div>
      )}
    </div>
  );
}

export function BrowserNotificationSettings({ profileId }: { profileId: string }) {
  const [permission, setPermission] =
    useState<ReturnType<typeof notificationStatus>>("unsupported");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setPermission(notificationStatus());
      setEnabled(remindersEnabled(profileId));
    };
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, [profileId]);

  async function toggle() {
    try {
      const next = enabled ? false : (await Notification.requestPermission()) === "granted";
      setPermission(notificationStatus());
      if (!setRemindersEnabled(profileId, next)) {
        toast.error("This browser could not save the setting.");
        return;
      }
      setEnabled(next);
      if (next) toast.success("Browser reminders are on");
    } catch {
      toast.error("This browser could not turn on notifications.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Get a deadline summary and a focus timer alert while Pace is open. Alerts omit task titles.
      </p>
      {permission === "unsupported" ? (
        <p className="text-sm">
          Notifications are unavailable in this browser. On iPhone and iPad, open Pace from the home
          screen.
        </p>
      ) : permission === "denied" && !enabled ? (
        <p className="text-sm">
          Allow notifications for Pace in your browser settings, then return here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={enabled ? "outline" : "default"}
            onClick={() => void toggle()}
          >
            {enabled ? "Turn off reminders" : "Enable browser reminders"}
          </Button>
          {enabled && permission === "granted" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                if (
                  !(await notifyPace(
                    "Pace reminders",
                    "Browser reminders are enabled on this device.",
                    "pace-test",
                    "/calendar",
                  ))
                ) {
                  toast.error("This browser couldn't display the notification.");
                }
              }}
            >
              Send test notification
            </Button>
          )}
        </div>
      )}
      <BackgroundReminders profileId={profileId} />
    </div>
  );
}
