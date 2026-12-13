import { DeadlineNotifications } from "@/components/browser-notifications";
import { getRouteApi, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { BarChart3, BookOpen, BookOpenCheck, CalendarDays, CheckSquare, Clock3, FolderKanban, LayoutDashboard, LogOut, MessageSquare, Newspaper, Plus, Settings, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile, useSaveAccountSettings } from "@/lib/db";
import { clearPendingSettings, readPendingSettings } from "@/lib/account-settings";
import { AppearanceProvider } from "@/components/appearance-provider";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { LazyTaskDialog } from "@/components/lazy-task-dialog";

const authenticated = getRouteApi("/_authenticated");

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/focus", label: "Focus", icon: Clock3 },
  { to: "/insights", label: "Insights", icon: BarChart3 },
  { to: "/courses", label: "Courses", icon: BookOpen },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;
const DESKTOP_NAV = [
  ...NAV.slice(0, -1),
  { to: "/study", label: "Study tools", icon: BookOpenCheck },
  { to: "/spaces", label: "Study spaces", icon: Users },
  { to: "/feedback", label: "Feedback", icon: MessageSquare },
  { to: "/updates", label: "Updates", icon: Newspaper },
  NAV[7],
] as const;

function Wordmark() {
  return (
    <Link to="/dashboard" className="flex items-center gap-2.5 px-2">
      <span className="app-wordmark-mark grid size-8 place-items-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">P</span>
      <span className="text-lg font-semibold tracking-tight">Pace</span>
    </Link>
  );
}

export function AppShell() {
  const { user } = authenticated.useRouteContext();
  const { data: profileRecord, isPending: profileLoading } = useProfile();
  const profile = profileRecord?.id === user.id ? profileRecord : null;
  const [addOpen, setAddOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const saveBeforeSignOut = useRef<(() => Promise<boolean>) | null>(null);
  const { mutate: recover } = useSaveAccountSettings();
  const profileId = profile?.id;
  useEffect(() => {
    if (!profileId) return;
    function restore() {
      if (!profileId) return;
      const pending = readPendingSettings(profileId);
      if (!pending) return;
      recover({ userId: profileId, patch: pending.patch }, {
        onSuccess: () => {
          clearPendingSettings(profileId, pending.id);
          toast.success("Settings saved");
        },
        onError: () => toast.error("Pace couldn’t finish saving your changes. Reload to retry when you’re online."),
      });
    }
    restore();
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) restore(); };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [profileId, recover]);

  // Keyboard shortcut: "n" opens new task (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input,textarea,select,[contenteditable=true]")) return;
      if (e.key === "n" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function signOut() {
    if (saveBeforeSignOut.current && !await saveBeforeSignOut.current()) return;
    // Stop this browser's subscription before invalidating its account session.
    const { disableWebPush } = await import("@/lib/web-push");
    await Promise.race([disableWebPush().catch(() => {}), new Promise<void>((resolve) => setTimeout(resolve, 1500))]);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Couldn't sign out. Please try again.");
      return;
    }
    await qc.cancelQueries();
    qc.clear();
    navigate({ to: "/auth", replace: true });
  }

  const initial = (profile?.display_name ?? "P").trim().charAt(0).toUpperCase() || "P";

  return (
    <AppearanceProvider key={user.id} profile={profile} loading={profileLoading || Boolean(profileRecord && !profile)} userId={user.id} saveBeforeSignOut={saveBeforeSignOut}>
    <div className="min-h-screen bg-background">
      {profile && <DeadlineNotifications profileId={profile.id} timeZone={profile.timezone} />}
      <aside className="app-sidebar fixed inset-y-0 left-0 z-20 hidden w-[15.5rem] flex-col overflow-y-auto overscroll-contain px-5 py-7">
        <Wordmark />
        <Button className="app-new-task-button mt-9 h-11 justify-start gap-2 rounded-xl shadow-card" onClick={() => setAddOpen(true)}>
          <Plus className="size-4" /> New task
          <kbd className="ml-auto rounded bg-primary-foreground/20 px-1.5 text-xs">N</kbd>
        </Button>
        <div className="mt-10 mb-2 px-3"><p className="text-xs font-medium text-muted-foreground">Workspace</p></div>
        <nav className="mt-3 flex flex-col gap-1">
          {DESKTOP_NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="app-nav-link flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
              activeProps={{ className: "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" }}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 border-t border-sidebar-border pt-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-display text-sm font-semibold text-accent-foreground">
            {initial}
          </span>
          <p className="min-w-0 flex-1 truncate text-sm font-medium">{profile?.display_name ?? "Student"}</p>
          <button
            onClick={signOut}
            aria-label="Sign out"
            className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-150 hover:-translate-y-px hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:translate-y-0 motion-reduce:transition-none"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      <main className="app-main page-wash pb-24">
        <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-10 lg:py-10 xl:px-14">
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav + floating add */}
      <button
        aria-label="New task"
        onClick={() => setAddOpen(true)}
        className="app-mobile-add fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lift min-[900px]:hidden"
      >
        <Plus className="size-6" />
      </button>
      <nav className="app-mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-8 border-t border-border bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="group flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground transition-colors duration-150 motion-reduce:transition-none hover:text-foreground" activeProps={{ className: "font-semibold text-primary" }}>
            <Icon className="size-5 transition-transform duration-150 group-hover:-translate-y-0.5 motion-reduce:transition-none" /> {label}
          </Link>
        ))}
      </nav>

      {addOpen && <LazyTaskDialog open={addOpen} onOpenChange={setAddOpen} />}
    </div>
    </AppearanceProvider>
  );
}
