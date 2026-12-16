import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyFocusOnce } from "@/lib/browser-notifications";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Pause, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { useTodayFocusSessions, useProfile, useTasks } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryState } from "@/components/query-state";
import { dateKeyInTimeZone } from "@/lib/task-utils";
import { createFocusTimerState, elapsedSeconds, pauseClock, remainingSeconds, resumeClock, type FocusTimerState, type FocusSessionKind } from "@/lib/focus-timer";
import { maxFocusSites, normalizeFocusSite, openStudyLauncher, sendFocusMessage } from "@/lib/focus-sites";

export const Route = createFileRoute("/_authenticated/focus")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Focus — Pace" }, { name: "description", content: "A quiet place to work on one thing at a time." }] }),
  component: FocusPage,
});

type TimerKind = FocusSessionKind;
type TimerState = FocusTimerState;
const formatTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;

function FocusPage() {
  const profileQuery = useProfile();
  const tasksQuery = useTasks();
  const profile = profileQuery.data;
  const sessionsQuery = useTodayFocusSessions(profile?.timezone, !profileQuery.isLoading && !!profile);
  const tasks = tasksQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const queryClient = useQueryClient();
  const saveSession = useMutation({
    mutationFn: async (row: import("@/integrations/supabase/types").Database["public"]["Tables"]["focus_sessions"]["Insert"]) => {
      const result = row.id
        ? await supabase.from("focus_sessions").upsert(row, { onConflict: "id", ignoreDuplicates: true })
        : await supabase.from("focus_sessions").insert(row);
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["focus_sessions"] }),
  });
  const [selectedTask, setSelectedTask] = useState("");
  const [intention, setIntention] = useState("");
  const [sites, setSites] = useState<string[]>([]);
  const [siteInput, setSiteInput] = useState("");
  const [siteError, setSiteError] = useState("");
  const [extensionReady, setExtensionReady] = useState(false);
  const [duration, setDuration] = useState(25);
  const [mode, setMode] = useState<TimerKind>("focus");
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  const studyLauncher = useRef<{ sessionId: string | undefined; popup: Window } | null>(null);
  const finishing = useRef(false);
  const automaticAttempt = useRef<number | null>(null);
  const storageKey = profile ? `pace-focus-timer:${profile.id}` : null;

  useEffect(() => {
    let active = true;
    void sendFocusMessage({ type: "status" }).then((ready) => {
      if (active) setExtensionReady(ready);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!profile?.id) return;
    setRestoredKey(null);
    setTimer(null);
    setSelectedTask("");
    setIntention("");
    setSites([]);
    setSiteInput("");
    setSiteError("");
    setMode("focus");
    automaticAttempt.current = null;
    setDuration(profile.focus_minutes || 25);
    try {
      const pendingTaskKey = `pace-focus-next-task:${profile.id}`;
      const pendingTaskId = localStorage.getItem(pendingTaskKey);
      const saved = localStorage.getItem(`pace-focus-timer:${profile.id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as TimerState;
        if (parsed && typeof parsed.startedAt === "number" && typeof parsed.endsAt === "number" && typeof parsed.accumulatedPausedMs === "number" && typeof parsed.plannedSeconds === "number" && ["focus", "short_break", "long_break"].includes(parsed.kind) && (parsed.pausedRemainingMs === null || typeof parsed.pausedRemainingMs === "number")) {
          setTimer(parsed);
          setSelectedTask(parsed.taskId ?? "");
          setMode(parsed.kind);
        }
      } else if (pendingTaskId) {
        setSelectedTask(pendingTaskId);
      }
      localStorage.removeItem(pendingTaskKey);
    } catch {
      // The timer still works when browser storage is disabled.
    }
    setRestoredKey(`pace-focus-timer:${profile.id}`);
  }, [profile?.id, profile?.focus_minutes]);

  useEffect(() => {
    if (!timer || timer.pausedRemainingMs !== null) return;

    // Background tabs throttle timers; reconcile immediately on return.
    const syncClock = () => {
      setNow(Date.now());
    };
    syncClock();
    document.addEventListener("visibilitychange", syncClock);
    const id = window.setInterval(syncClock, 500);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", syncClock);
    };
  }, [timer]);

  useEffect(() => {
    if (!storageKey || restoredKey !== storageKey) return;
    try {
      if (timer) localStorage.setItem(storageKey, JSON.stringify(timer));
      else localStorage.removeItem(storageKey);
    } catch { /* Continue in memory. */ }
  }, [timer, storageKey, restoredKey]);

  const plannedSeconds = timer?.plannedSeconds ?? duration * 60;
  const remaining = timer
    ? Math.max(0, Math.ceil((timer.pausedRemainingMs ?? Math.max(0, timer.endsAt - now)) / 1000))
    : plannedSeconds;
  const selected = timer ? (timer.taskId ? tasks.find((task) => task.id === timer.taskId) : undefined) : tasks.find((task) => task.id === selectedTask);
  const todaySessions = sessions.filter((session) => session.kind === "focus" && dateKeyInTimeZone(new Date(session.started_at), profile?.timezone) === dateKeyInTimeZone(new Date(), profile?.timezone));
  const todayMinutes = Math.round(todaySessions.reduce((sum, session) => sum + session.duration_seconds, 0) / 60);
  const activeTasks = tasks.filter((task) => task.status !== "done");

  async function finish(completed: boolean) {
    if (!timer || !profile || finishing.current) return;
    finishing.current = true;
    const end = Date.now();
    const started = new Date(timer.startedAt);
    const seconds = elapsedSeconds(timer, end);
    try {
      await saveSession.mutateAsync({
        ...(timer.sessionId && { id: timer.sessionId }),
        user_id: profile.id,
        task_id: timer.taskId,
        course_id: timer.kind === "focus" ? tasks.find((task) => task.id === timer.taskId)?.course_id ?? null : null,
        kind: timer.kind,
        started_at: started.toISOString(),
        ended_at: new Date(end).toISOString(),
        duration_seconds: completed ? plannedSeconds : seconds,
        planned_seconds: plannedSeconds,
        completed,
      });
      if (timer.sessionId) void sendFocusMessage({ type: "stop", sessionId: timer.sessionId });
      setTimer(null);
      if (completed) notifyFocusOnce(profile.id, timer.startedAt, timer.kind);
      toast.success(completed ? (timer.kind === "focus" ? "Focus session completed" : "Break completed") : "Session saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the focus session");
    } finally {
      finishing.current = false;
    }
  }

  useEffect(() => {
    if (timer && timer.pausedRemainingMs === null && remaining === 0 && automaticAttempt.current !== timer.startedAt) {
      automaticAttempt.current = timer.startedAt;
      void finish(true);
    }
  }, [remaining, timer, finish]);

  function sitesWithInput() {
    if (!siteInput.trim()) return sites;
    const url = normalizeFocusSite(siteInput);
    if (!url) {
      setSiteError("Enter a website address, like docs.google.com.");
      return null;
    }
    if (sites.includes(url)) return sites;
    if (sites.length === maxFocusSites) {
      setSiteError(`Choose up to ${maxFocusSites} study sites.`);
      return null;
    }
    return [...sites, url];
  }

  function openStudyWindow(session: TimerState) {
    if (!session.sites?.length) return;
    if (extensionReady && session.sessionId) {
      void sendFocusMessage({
        type: "start",
        sessionId: session.sessionId,
        sites: session.sites,
        endsAt: session.pausedRemainingMs === null ? session.endsAt : null,
      }).then((ok) => {
        if (ok) return;
        setExtensionReady(false);
        toast.error("Pace Focus couldn’t open the filtered window. Use Open study window to try the link launcher.");
      });
      return;
    }
    const open = studyLauncher.current;
    if (open && open.sessionId === session.sessionId && !open.popup.closed) {
      open.popup.focus();
      return;
    }
    const popup = openStudyLauncher(session.sites);
    if (popup) studyLauncher.current = { sessionId: session.sessionId, popup };
    else toast.error("Your browser blocked the window. Allow pop-ups for Pace, then choose Open study window.");
  }

  function start() {
    const studySites = mode === "focus" ? sitesWithInput() : [];
    if (!studySites) return;
    const startAt = Date.now();
    const session = {
      ...createFocusTimerState(mode, duration, selectedTask || null, startAt),
      sessionId: crypto.randomUUID(),
      ...(mode === "focus" && { intention: intention.trim(), sites: studySites }),
    };
    setTimer(session);
    setNow(startAt);
    setIntention("");
    setSites([]);
    setSiteInput("");
    setSiteError("");
    openStudyWindow(session);
    if (mode === "focus" && selected?.status === "todo") {
      void (async () => {
        const result = await supabase.from("tasks").update({ status: "in_progress" }).eq("id", selected.id).eq("status", "todo");
        if (result.error) toast.error("The timer started, but Pace couldn’t update the task status.");
        else await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      })();
    }
  }
  function pause() {
    if (!timer || timer.pausedRemainingMs !== null) return;
    setTimer(pauseClock(timer));
    if (timer.sessionId) void sendFocusMessage({ type: "clock", sessionId: timer.sessionId, endsAt: null });
  }
  function resume() {
    if (!timer || timer.pausedRemainingMs === null) return;
    const resumed = resumeClock(timer);
    setTimer(resumed);
    if (resumed.sessionId) void sendFocusMessage({ type: "clock", sessionId: resumed.sessionId, endsAt: resumed.endsAt });
    setNow(Date.now());
  }
  function reset() {
    if (timer?.sessionId) void sendFocusMessage({ type: "stop", sessionId: timer.sessionId });
    setTimer(null);
    finishing.current = false;
  }

  if (profileQuery.isLoading || tasksQuery.isLoading || sessionsQuery.isLoading) return <QueryState loading loadingLabel="Preparing your focus space…" />;
  const error = profileQuery.error ?? tasksQuery.error ?? sessionsQuery.error;
  if (error) return <QueryState error={error} onRetry={() => { void Promise.all([profileQuery.refetch(), tasksQuery.refetch(), sessionsQuery.refetch()]); }} />;
  if (!profile) return <QueryState error={new Error("Your profile is unavailable. Please sign in again.")} />;

  const progress = timer ? Math.min(100, Math.max(0, ((plannedSeconds - remaining) / plannedSeconds) * 100)) : 0;
  return (
    <div className="mx-auto max-w-4xl">
      <header className="page-intro mb-8 border-b border-border/70 pb-6">
        <p className="overline-label mb-2">SINGLE-TASK WORKSPACE</p>
        <h1 className="text-5xl font-semibold">Focus<span className="text-primary">.</span></h1>
        <p className="mt-2 text-sm text-muted-foreground">One task. One session. Give it your attention.</p>
      </header>
      <section className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-10">
        <div className="mx-auto max-w-xl text-center">
          <p className="text-sm font-medium text-muted-foreground">{timer ? (timer.pausedRemainingMs === null ? (timer.kind === "focus" ? "FOCUS SESSION" : "BREAK IN PROGRESS") : "SESSION PAUSED") : "READY WHEN YOU ARE"}</p>
          <div className="relative mx-auto my-7 grid size-64 place-items-center rounded-full border-[10px] border-muted sm:size-72" role="timer" aria-live="off">
            <svg className="absolute inset-0 size-full -rotate-90" viewBox="0 0 288 288" aria-hidden="true">
              <circle cx="144" cy="144" r="134" fill="none" stroke="currentColor" strokeOpacity=".08" strokeWidth="8" />
              <circle cx="144" cy="144" r="134" fill="none" stroke="currentColor" className="text-primary" strokeWidth="8" strokeLinecap="round" strokeDasharray={Math.PI * 268} strokeDashoffset={Math.PI * 268 * (1 - progress / 100)} />
            </svg>
            <div><p className="font-display text-6xl font-semibold tabular-nums tracking-tight">{formatTime(remaining)}</p><p className="mt-2 text-sm text-muted-foreground">{timer ? (timer.pausedRemainingMs === null ? "Time remaining" : "Paused") : `${duration} minute session`}</p></div>
          </div>
          {!timer && mode === "focus" && todaySessions.filter((session) => session.completed).length > 0
            && todaySessions.filter((session) => session.completed).length % Math.max(2, profile.long_break_every) === 0
            && <p className="mb-3 text-sm text-muted-foreground">You’ve reached your long-break interval.</p>}
          {!timer && <div className="mx-auto mb-5 max-w-sm space-y-3 text-left">
            <div className="flex flex-wrap gap-2">
              {([{ id: "focus", label: "Focus", minutes: profile.focus_minutes }, { id: "short_break", label: "Short break", minutes: profile.short_break_minutes }, { id: "long_break", label: "Long break", minutes: profile.long_break_minutes }] as const).map((option) => (
                <Button key={option.id} type="button" size="sm" variant={mode === option.id ? "secondary" : "outline"} aria-pressed={mode === option.id} onClick={() => { setMode(option.id); setDuration(option.minutes); }}>{option.label}</Button>
              ))}
            </div>
            {mode === "focus" && <>
              <label htmlFor="focus-intention" className="block text-sm font-medium">What are you working on?</label>
              <Input id="focus-intention" placeholder="e.g. Finish my physics notes" value={intention}
                maxLength={120} onChange={(event) => setIntention(event.target.value)} />
              <label htmlFor="focus-task" className="block text-sm font-medium">Link a Pace task</label>
              <Select value={selectedTask || "__none__"} onValueChange={(value) => setSelectedTask(value === "__none__" ? "" : value)}>
                <SelectTrigger id="focus-task"><SelectValue placeholder="Choose a task (optional)" /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">No specific task</SelectItem>{activeTasks.map((task) => <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>)}</SelectContent>
              </Select>
              <label htmlFor="focus-duration" className="block text-sm font-medium">Session length</label>
              <Select value={String(duration)} onValueChange={(value) => setDuration(Number(value))}>
                <SelectTrigger id="focus-duration"><SelectValue /></SelectTrigger>
                <SelectContent>{[...new Set([15, 20, 25, 30, 45, 50, 60, 90, profile.focus_minutes])].sort((a, b) => a - b).map((minutes) => <SelectItem key={minutes} value={String(minutes)}>{minutes} minutes</SelectItem>)}</SelectContent>
              </Select>
              <fieldset className="space-y-2 border-t border-border pt-3">
                <legend className="text-sm font-medium">Study sites</legend>
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = sitesWithInput();
                    if (!next) return;
                    setSites(next);
                    setSiteInput("");
                    setSiteError("");
                  }}
                >
                  <Input
                    aria-label="Study website address"
                    aria-invalid={Boolean(siteError)}
                    autoCapitalize="off"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={2048}
                    placeholder="e.g. docs.google.com"
                    value={siteInput}
                    onChange={(event) => {
                      setSiteInput(event.target.value);
                      setSiteError("");
                    }}
                  />
                  <Button variant="outline" type="submit" disabled={!siteInput.trim()}>Add</Button>
                </form>
                {siteError && <p role="alert" className="text-sm text-destructive">{siteError}</p>}
                {sites.length > 0 && (
                  <ul className="divide-y divide-border text-sm">
                    {sites.map((site) => (
                      <li key={site} className="flex items-center justify-between gap-2 py-1">
                        <span className="truncate" title={site}>{site.replace(/^https?:\/\//, "")}</span>
                        <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${site}`}
                          onClick={() => {
                            setSites(sites.filter((url) => url !== site));
                            setSiteError("");
                          }}>
                          <X aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  {extensionReady ? "Pace Focus will keep the study window on your chosen websites during your timer." : (
                    <>Starting focus opens your study links in a separate window. Website blocking requires the{" "}
                    <a href="https://github.com/DarkStar541/Pace/blob/design/neutral-apple-inspired/extensions/pace-focus/README.md"
                      target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">Pace Focus extension</a>.</>
                  )}
                </p>
              </fieldset>
            </>}
          </div>}
          {timer && (timer.intention || selected) && <p className="mb-5 break-words text-sm text-muted-foreground">Working on <span className="font-medium text-foreground">{timer.intention || selected?.title}</span></p>}
          <div className="flex flex-wrap justify-center gap-2">
            {!timer ? <Button size="lg" onClick={start}><Play className="mr-2 size-4" /> Start {mode === "focus" ? "focus" : mode === "short_break" ? "short break" : "long break"}</Button> : <>
              {timer.pausedRemainingMs === null ? <Button size="lg" variant="outline" onClick={pause}><Pause className="mr-2 size-4" /> Pause</Button> : <Button size="lg" onClick={resume}><Play className="mr-2 size-4" /> Resume</Button>}
              <Button size="lg" variant="outline" onClick={() => void finish(remaining === 0)} disabled={saveSession.isPending}><Check className="mr-2 size-4" /> {remaining === 0 ? "Save completed session" : "Finish early"}</Button>
              <Button size="lg" variant="ghost" disabled={saveSession.isPending} onClick={reset}><RotateCcw className="mr-2 size-4" /> Discard</Button>
              {!!timer.sites?.length && remaining > 0 && (
                <Button size="lg" variant="ghost" onClick={() => openStudyWindow(timer)}><ExternalLink className="mr-2 size-4" /> Open study window</Button>
              )}
            </>}
          </div>
        </div>
      </section>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5"><p className="text-sm text-muted-foreground">Focus today</p><p className="mt-2 text-3xl font-semibold tabular-nums">{Math.floor(todayMinutes / 60)}h {todayMinutes % 60}m</p><p className="mt-1 text-xs text-muted-foreground">{todaySessions.length} recorded sessions</p></section>
        <section className="rounded-2xl border border-border bg-card p-5"><p className="text-sm text-muted-foreground">Recent sessions</p>{sessions.slice(0, 4).length ? <ul className="mt-3 space-y-2">{sessions.slice(0, 4).map((session) => <li key={session.id} className="flex justify-between gap-3 text-sm"><span className="truncate">{tasks.find((task) => task.id === session.task_id)?.title ?? "Independent focus"}</span><span className="shrink-0 text-muted-foreground">{Math.round(session.duration_seconds / 60)} min</span></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Your completed sessions will appear here.</p>}</section>
      </div>
    </div>
  );
}
