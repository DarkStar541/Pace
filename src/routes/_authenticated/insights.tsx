import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { addDays, format, parseISO } from "date-fns";

import { useCourses, useFocusSessions, useProfile, useTasks } from "@/lib/db";
import { dateKeyInTimeZone, parsePlanned, toDateKey } from "@/lib/task-utils";
import { QueryState } from "@/components/query-state";
import { Button } from "@/components/ui/button";
import { focusMinutesByDate } from "@/lib/insights";

const InsightsCharts = lazy(() => import("@/components/insights-charts").then((module) => ({ default: module.InsightsCharts })));

export const Route = createFileRoute("/_authenticated/insights")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Insights — Pace" }, { name: "description", content: "Understand your study patterns and focus habits." }] }),
  component: InsightsPage,
});

type Period = 7 | 30 | 90;
const keyDate = (key: string) => parsePlanned(key) ?? parseISO(key);

function InsightsPage() {
  const profileQuery = useProfile();
  const tasksQuery = useTasks();
  const sessionsQuery = useFocusSessions();
  const profile = profileQuery.data;
  const { data: tasks = [] } = tasksQuery;
  const { data: sessions = [] } = sessionsQuery;
  const coursesQuery = useCourses();
  const [period, setPeriod] = useState<Period>(30);
  const timeZone = profile?.timezone;

  const today = dateKeyInTimeZone(new Date(), timeZone);
  const focusByDate = useMemo(() => focusMinutesByDate(sessions, timeZone), [sessions, timeZone]);
  const data = useMemo(() => {
    const todayDate = keyDate(today);
    const days = Array.from({ length: period }, (_, index) => {
      const date = addDays(todayDate, index - period + 1);
      const key = toDateKey(date);
      return { key, label: format(date, period === 7 ? "EEE" : "MMM d"), focusMinutes: 0, completedTasks: 0, plannedTasks: 0 };
    });
    const byKey = new Map(days.map((day) => [day.key, day]));

    for (const [key, minutes] of focusByDate) {
      const bucket = byKey.get(key);
      if (bucket) bucket.focusMinutes = minutes;
    }
    for (const task of tasks) {
      if (task.completed_at) {
        const bucket = byKey.get(dateKeyInTimeZone(new Date(task.completed_at), timeZone));
        if (bucket) bucket.completedTasks += 1;
      }
      if (task.planned_date) {
        const bucket = byKey.get(task.planned_date);
        if (bucket && task.status !== "done") bucket.plannedTasks += 1;
      }
    }
    const heatStart = addDays(todayDate, -83);
    const heat = Array.from({ length: 84 }, (_, index) => {
      const date = addDays(heatStart, index);
      const key = toDateKey(date);
      const minutes = focusByDate.get(key) ?? 0;
      return { key, label: format(date, "MMM d"), minutes };
    });
    const totalFocus = days.reduce((sum, day) => sum + day.focusMinutes, 0);
    const completed = days.reduce((sum, day) => sum + day.completedTasks, 0);
    const planned = days.reduce((sum, day) => sum + day.plannedTasks, 0);
    const average = Math.round(totalFocus / period);
    const perCourse = new Map<string, number>();
    const perTask = new Map<string, number>();
    const range = new Set(days.map((day) => day.key));
    for (const session of sessions) {
      if (session.kind !== "focus" || !range.has(dateKeyInTimeZone(new Date(session.started_at), timeZone))) continue;
      if (session.course_id) perCourse.set(session.course_id, (perCourse.get(session.course_id) ?? 0) + session.duration_seconds);
      if (session.task_id) perTask.set(session.task_id, (perTask.get(session.task_id) ?? 0) + session.duration_seconds);
    }
    return { perCourse, perTask, days, heat, totalFocus, completed, planned, average, activeDays: heat.filter((day) => day.minutes > 0).length };
  }, [tasks, sessions, period, timeZone, focusByDate, today]);

  if (profileQuery.isLoading || tasksQuery.isLoading || coursesQuery.isLoading || sessionsQuery.isLoading) return <QueryState loading loadingLabel="Building your insights…" />;
  const error = profileQuery.error ?? tasksQuery.error ?? coursesQuery.error ?? sessionsQuery.error;
  if (error) return <QueryState error={error} onRetry={() => { void Promise.all([profileQuery.refetch(), tasksQuery.refetch(), coursesQuery.refetch(), sessionsQuery.refetch()]); }} />;
  if (!profile) return <QueryState error={new Error("Your profile is unavailable. Please sign in again.")} />;

  const courseNames = new Map((coursesQuery.data ?? []).map((course) => [course.id, course.name]));
  const taskNames = new Map(tasks.map((task) => [task.id, task.title]));
  const { perCourse, perTask } = data;
  const ranked = (totals: Map<string, number>, names: Map<string, string>) => [...totals]
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, seconds]) => ({ id, name: names.get(id) ?? "Unavailable item", minutes: Math.round(seconds / 60) }));
  const maxMinutes = Math.max(1, ...data.heat.map((day) => day.minutes));
  return (
    <div>
      <header className="page-intro mb-8 flex flex-wrap items-end gap-4 border-b border-border/70 pb-6">
        <div className="mr-auto"><p className="overline-label mb-2">YOUR STUDY PATTERNS</p><h1 className="text-5xl font-semibold">Insights<span className="text-primary">.</span></h1><p className="mt-2 text-sm text-muted-foreground">A clearer picture of where your time goes.</p></div>
        <div className="flex gap-1 rounded-lg bg-muted p-1" aria-label="Insight period">
          {([7, 30, 90] as Period[]).map((value) => <Button key={value} size="sm" variant={period === value ? "secondary" : "ghost"} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value} days</Button>)}
        </div>
      </header>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={`Focus time · ${period} days`} value={`${Math.floor(data.totalFocus / 60)}h ${data.totalFocus % 60}m`} />
        <Metric label="Tasks completed" value={String(data.completed)} />
        <Metric label="Planned work items" value={String(data.planned)} />
        <Metric label="Average focus / day" value={`${data.average} min`} />
      </div>
      <Suspense fallback={<div className="grid gap-5 xl:grid-cols-2"><div className="h-80 animate-pulse rounded-2xl bg-muted" /><div className="h-80 animate-pulse rounded-2xl bg-muted" /></div>}>
        <InsightsCharts data={data.days} period={period} />
      </Suspense>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <FocusBreakdown title="Focus by course" rows={ranked(perCourse, courseNames)} />
        <FocusBreakdown title="Focus by task" rows={ranked(perTask, taskNames)} />
      </div>
      <section className="mt-5 rounded-2xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="font-semibold">Focus activity</h2><p className="mt-1 text-sm text-muted-foreground">The last 12 weeks, based on your saved timezone.</p></div><p className="text-sm text-muted-foreground">{data.activeDays} active days</p></div>
        <div className="mt-5 grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-2">
          {data.heat.map((day) => {
            const intensity = day.minutes === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((day.minutes / maxMinutes) * 4)));
            return <div key={day.key} title={`${day.label}: ${day.minutes} focus minutes`} aria-label={`${day.label}: ${day.minutes} focus minutes`} className="size-3.5 rounded-[3px] border border-border/50" style={{ background: intensity ? `color-mix(in srgb, var(--primary) ${intensity * 20}%, var(--muted))` : "var(--muted)" }} />;
          })}
        </div>
        <div className="mt-2 flex items-center justify-end gap-2 text-xs text-muted-foreground"><span>Less</span>{[0,1,2,3,4].map((level) => <span key={level} className="size-3 rounded-[3px] border border-border/50" style={{ background: level ? `color-mix(in srgb, var(--primary) ${level * 20}%, var(--muted))` : "var(--muted)" }} />)}<span>More</span></div>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <section className="rounded-2xl border border-border bg-card p-5 shadow-card"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p></section>;
}

function FocusBreakdown({ title, rows }: { title: string; rows: { id: string; name: string; minutes: number }[] }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <h2 className="font-semibold">{title}</h2>
      {rows.length ? <ul className="mt-2 divide-y divide-border text-sm">
        {rows.map((row) => <li key={row.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words">{row.name}</span><span className="shrink-0 tabular-nums text-muted-foreground">{row.minutes} min</span></li>)}
      </ul> : <p className="mt-2 text-sm text-muted-foreground">No linked sessions in this period.</p>}
    </section>
  );
}
