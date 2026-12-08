import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { notifyPace, remindersEnabled } from "@/lib/browser-notifications";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useTodayFocusSessions, useProfile, useTasks } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryState } from "@/components/query-state";
import { dateKeyInTimeZone } from "@/lib/task-utils";
import { createFocusTimerState, elapsedSeconds, pauseClock, remainingSeconds, resumeClock, type FocusTimerState, type FocusSessionKind } from "@/lib/focus-timer";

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
  const [duration, setDuration] = useState(25);
  const [mode, setMode] = useState<TimerKind>("focus");
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  const finishing = useRef(false);
  const automaticAttempt = useRef<number | null>(null);
  const storageKey = profile ? `pace-focus-timer:${profile.id}` : null;

  useEffect(() => {
    if (!profile?.id) return;
    setRestoredKey(null);
    setTimer(null);
    setSelectedTask("");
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
      setTimer(null);
      if (completed && remindersEnabled(profile.id)) void notifyPace(timer.kind === "focus" ? "Focus session complete" : "Break complete", "Your Pace timer has finished.", "pace-focus", "/focus");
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

  function start() {
    const startAt = Date.now();
    setTimer({ ...createFocusTimerState(mode, duration, selectedTask || null, startAt), sessionId: crypto.randomUUID() });
    setNow(startAt);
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
  }
  function resume() {
    if (!timer || timer.pausedRemainingMs === null) return;
    setTimer(resumeClock(timer));
    setNow(Date.now());
  }
  function reset() {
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
              <label htmlFor="focus-task" className="block text-sm font-medium">Work on</label>
              <Select value={selectedTask || "__none__"} onValueChange={(value) => setSelectedTask(value === "__none__" ? "" : value)}>
                <SelectTrigger id="focus-task"><SelectValue placeholder="Choose a task (optional)" /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">No specific task</SelectItem>{activeTasks.map((task) => <SelectItem key={task.id} value={task.id}>{task.title}</SelectItem>)}</SelectContent>
              </Select>
              <label htmlFor="focus-duration" className="block text-sm font-medium">Session length</label>
              <Select value={String(duration)} onValueChange={(value) => setDuration(Number(value))}>
                <SelectTrigger id="focus-duration"><SelectValue /></SelectTrigger>
                <SelectContent>{[...new Set([15, 20, 25, 30, 45, 50, 60, 90, profile.focus_minutes])].sort((a, b) => a - b).map((minutes) => <SelectItem key={minutes} value={String(minutes)}>{minutes} minutes</SelectItem>)}</SelectContent>
              </Select>
            </>}
          </div>}
          {timer && selected && <p className="mb-5 text-sm text-muted-foreground">Working on <span className="font-medium text-foreground">{selected.title}</span></p>}
          <div className="flex flex-wrap justify-center gap-2">
            {!timer ? <Button size="lg" onClick={start}><Play className="mr-2 size-4" /> Start {mode === "focus" ? "focus" : mode === "short_break" ? "short break" : "long break"}</Button> : <>
              {timer.pausedRemainingMs === null ? <Button size="lg" variant="outline" onClick={pause}><Pause className="mr-2 size-4" /> Pause</Button> : <Button size="lg" onClick={resume}><Play className="mr-2 size-4" /> Resume</Button>}
              <Button size="lg" variant="outline" onClick={() => void finish(remaining === 0)} disabled={saveSession.isPending}><Check className="mr-2 size-4" /> {remaining === 0 ? "Save completed session" : "Finish early"}</Button>
              <Button size="lg" variant="ghost" disabled={saveSession.isPending} onClick={reset}><RotateCcw className="mr-2 size-4" /> Discard</Button>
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
