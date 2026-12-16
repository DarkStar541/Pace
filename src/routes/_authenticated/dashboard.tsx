import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useState } from "react";
import { addDays, format, startOfDay } from "date-fns";
import { ArrowDown, ArrowUp, Check, EyeOff, GripVertical, Plus, Settings2 } from "lucide-react";
import { colorVar, useCourses, useTodayFocusSessions, useProfile, useSave, useTasks, type Course, type Task } from "@/lib/db";
import { calendarDays, dateKeyInTimeZone, hourInTimeZone, parsePlanned, isForToday, isOverdue, upcomingWindow, todayProgress, toDateKey, uniqueDeadlineTasks, weeklyWorkload } from "@/lib/task-utils";
import { CalendarTask } from "@/components/calendar-task";
import { projectRecurringOccurrences } from "@/lib/recurrence";
import { TaskRow } from "@/components/task-row";
import { LazyTaskDialog } from "@/components/lazy-task-dialog";
import { CourseIcon } from "@/components/course-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { QueryState } from "@/components/query-state";
import { AiQuickAdd } from "@/components/ai-quick-add";
import { useScrollToLoadedSection } from "@/hooks/use-scroll-to-loaded-section";

export const Route = createFileRoute("/_authenticated/dashboard")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Dashboard — Pace" }, { name: "description", content: "Today's work, deadlines and exams at a glance." }, { property: "og:title", content: "Dashboard — Pace" }, { property: "og:description", content: "Today's work, deadlines and exams at a glance." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Dashboard,
});

const WIDGETS: Record<string, { label: string; wide?: boolean }> = {
  today: { label: "Today" },
  overdue: { label: "Overdue" },
  upcoming: { label: "Upcoming assignments" },
  exams: { label: "Upcoming exams" },
  calendar: { label: "This week", wide: true },
  workload: { label: "Weekly workload" },
  courses: { label: "Recent courses" },
  ai: { label: "AI Quick Add" },
};

function Dashboard() {
  const profileQuery = useProfile();
  const tasksQuery = useTasks();
  const coursesQuery = useCourses();
  const { data: profile } = profileQuery;
  const sessionsQuery = useTodayFocusSessions(profile?.timezone, !profileQuery.isLoading && !!profile);
  const { data: tasks = [] } = tasksQuery;
  const { data: courses = [] } = coursesQuery;
  const { data: sessions = [] } = sessionsQuery;
  const saveProfile = useSave("profiles");
  const [customizing, setCustomizing] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setNow(new Date()); };
    const interval = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const savedLayout = ((profile?.dashboard_widgets as string[] | undefined) ?? []).filter((key) => Object.hasOwn(WIDGETS, key));
  // AI Quick Add is a core Pace action: keep it visible and first for every account.
  const layout = ["ai", ...new Set(savedLayout.filter((key) => key !== "ai"))];
  const hidden = Object.keys(WIDGETS).filter((k) => !layout.includes(k));
  const persist = (next: string[]) => profile && saveProfile.mutate({ id: profile.id, dashboard_widgets: next });
  const moveTo = (key: string, idx: number) => {
    const next = layout.filter((k) => k !== key);
    next.splice(Math.max(1, Math.min(idx, next.length)), 0, key);
    persist(next);
  };

  const timeZone = profile?.timezone;
  const weekStartsOn = profile?.week_starts_on === 0 ? 0 : 1;
  const fallback = profile?.default_duration_minutes ?? 60;
  const hour = hourInTimeZone(now, timeZone);
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const summary = useMemo(() => {
    const deadlines = uniqueDeadlineTasks(tasks);
    const due = deadlines.filter(upcomingWindow(7, now, timeZone));
    const examWindow = upcomingWindow(30, now, timeZone);
    const isExam = (task: Task) => task.task_type === "exam" || task.task_type === "quiz";
    const days = weeklyWorkload(tasks, now, weekStartsOn, fallback, timeZone);
    return {
      today: tasks.filter((t) => isForToday(t, now, timeZone)),
      overdue: tasks.filter((t) => isOverdue(t, now)),
      upcoming: due.filter((t) => !isExam(t)),
      exams: deadlines.filter((t) => isExam(t) && examWindow(t)),
      dueThisWeek: due.length,
      overdueCount: deadlines.filter((t) => isOverdue(t, now)).length,
      progressToday: todayProgress(tasks, now, timeZone),
      days,
      weekMin: days.reduce((sum, day) => sum + day.minutes, 0),
    };
  }, [tasks, now, timeZone, weekStartsOn, fallback]);
  const ctx = { tasks, courses, courseMap, onOpen: setEditing, timeZone, summary };
  const { dueThisWeek, overdueCount, progressToday, weekMin } = summary;
  const focusMin = Math.round(sessions.reduce((sum, session) =>
    session.kind === "focus" ? sum + session.duration_seconds : sum, 0) / 60);
  const hours = (minutes: number) => `${Math.round((minutes / 60) * 10) / 10}h`;
  const stats: { value: number; label: string; tone?: "danger" | undefined }[] = [
    { value: summary.today.length, label: "tasks planned today" },
    { value: dueThisWeek, label: "tasks due this week" },
    { value: overdueCount, label: "overdue tasks", tone: overdueCount ? "danger" : undefined },
  ];
  const queries = [profileQuery, tasksQuery, coursesQuery, sessionsQuery];
  const loading = queries.some((query) => query.isLoading);
  useScrollToLoadedSection(loading);
  if (loading) return <QueryState loading loadingLabel="Loading your workspace…" />;
  const queryError = queries.find((query) => query.error)?.error;
  if (queryError) return <QueryState error={queryError} onRetry={() => { void Promise.all(queries.map((query) => query.refetch())); }} />;

  return (
    <div>
      <header className="dashboard-heading mb-8 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="mr-auto">
          <p className="overline-label">YOUR STUDY SPACE <span className="mx-2 opacity-50">/</span> {format(parsePlanned(dateKeyInTimeZone(new Date(), ctx.timeZone)) ?? new Date(), "EEEE, MMMM d")}</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight md:text-5xl">
            {greet}{profile?.display_name ? `, ${profile.display_name.split(" ")[0]}` : ""}
          </h1>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
            {stats.map((s) => (
              <span key={s.label} className="dashboard-stat">
                <span className={cn("font-display text-2xl font-semibold", s.tone === "danger" ? "text-destructive" : "text-foreground")}>{s.value}</span>
                <span className="text-xs text-muted-foreground">{s.label}</span>
              </span>
            ))}
          </div>
        </div>
          <div className="dashboard-gauge-strip" aria-label="Today's progress and workload">
            <Gauge value={progressToday.completionRatio} label={`${progressToday.completed}/${progressToday.total}`} sub="tasks completed today" />
            <Gauge value={focusMin / 120} label={focusMin >= 60 ? hours(focusMin) : `${focusMin}m`} sub="focus today · 2h goal" />
            <Gauge value={weekMin / 1200} label={hours(weekMin)} sub="scheduled time this week" />
          </div>
        <Button variant={customizing ? "default" : "outline"} size="sm" onClick={() => setCustomizing((c) => !c)}>
          {customizing ? <><Check className="size-4" /> Done</> : <><Settings2 className="size-4" /> Customize</>}
        </Button>
      </header>


      {customizing && hidden.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-border p-3 text-sm">
          <span className="text-muted-foreground">Add widget:</span>
          {hidden.map((k) => <Button key={k} size="sm" variant="secondary" onClick={() => persist([...layout, k])}><Plus className="size-3.5" /> {WIDGETS[k]?.label}</Button>)}
        </div>
      )}

      <div className={customizing ? "dashboard-customize-layout" : "dashboard-composition theme-widget-layout"}>
        {layout.map((key, index) => (
            <div
              key={key}
              id={key === "ai" ? "quick-add" : undefined}
              data-widget={key}
              style={key === "ai" ? { gridColumn: "1 / -1" } : undefined}
              draggable={customizing && key !== "ai"}
              onDragStart={() => setDragKey(key)}
              onDragOver={(e) => customizing && e.preventDefault()}
              onDrop={() => { if (dragKey && dragKey !== key) moveTo(dragKey, index); setDragKey(null); }}
              className={cn(
                "dashboard-widget relative transition-shadow",
                key === "ai" && "dashboard-ai-quick-add scroll-mt-4",
                !customizing && "hover:shadow-lift",
                customizing && "cursor-move ring-1 ring-primary/30",
                dragKey === key && "opacity-50",
              )}
            >
              <div className="dashboard-widget-heading mb-3 flex items-center gap-2 border-b border-border/70 pb-2.5">
                {customizing && key !== "ai" && <GripVertical className="size-4 text-muted-foreground" />}
                <h2 className="overline-label">{WIDGETS[key]?.label}</h2>
                {customizing && key !== "ai" && (
                  <div className="ml-auto flex gap-1">
                    <Button size="icon" variant="ghost" className="size-7" disabled={index === 1} onClick={() => moveTo(key, index - 1)} aria-label="Move up"><ArrowUp className="size-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="size-7" disabled={index === layout.length - 1} onClick={() => moveTo(key, index + 1)} aria-label="Move down"><ArrowDown className="size-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="size-7" onClick={() => persist(layout.filter((k) => k !== key))} aria-label="Hide widget"><EyeOff className="size-3.5" /></Button>
                  </div>
                )}
              </div>
              <Widget id={key} {...ctx} />
            </div>
        ))}
      </div>
      {editing && <LazyTaskDialog open={true} onOpenChange={(o) => !o && setEditing(null)} task={editing} />}
    </div>
  );
}


type Ctx = {
  tasks: Task[];
  courses: Course[];
  courseMap: Map<string, Course>;
  onOpen: (t: Task) => void;
  timeZone: string | undefined;
  summary: {
    today: Task[];
    overdue: Task[];
    upcoming: Task[];
    exams: Task[];
    days: ReturnType<typeof weeklyWorkload>;
  };
};

function TaskList({ items, ctx, empty }: { items: Task[]; ctx: Ctx; empty: string }) {
  if (!items.length) return <p className="py-3 text-sm text-muted-foreground">{empty}</p>;
  return <div className="-mx-2">{items.slice(0, 6).map((t) => <TaskRow key={t.id} task={t} course={t.course_id ? ctx.courseMap.get(t.course_id) : undefined} onOpen={ctx.onOpen} compact timeZone={ctx.timeZone} />)}{items.length > 6 && <Link to="/tasks" className="block px-3 pt-1 text-xs text-primary">+{items.length - 6} more</Link>}</div>;
}

function Widget({ id, ...ctx }: { id: string } & Ctx) {
  const { summary } = ctx;
  switch (id) {
    case "today": return <TaskList items={summary.today} ctx={ctx} empty="Nothing planned for today." />;
    case "overdue": return <TaskList items={summary.overdue} ctx={ctx} empty="No overdue work. Nice." />;
    case "upcoming": return <TaskList items={summary.upcoming} ctx={ctx} empty="No deadlines in the next 7 days." />;
    case "exams": return <TaskList items={summary.exams} ctx={ctx} empty="No exams in the next 30 days." />;
    case "workload": return <Workload {...ctx} />;
    case "calendar": return <WeekStrip {...ctx} />;
    case "courses": return <RecentCourses courses={ctx.courses} />;
    case "ai": return <AiQuickAdd />;
    default: return null;
  }
}

function Workload({ summary, timeZone }: Ctx) {
  const { days } = summary;
  const todayKey = dateKeyInTimeZone(new Date(), timeZone);
  const max = Math.max(120, ...days.map((d) => d.minutes));
  return (
    <div className="flex h-36 items-end gap-2 pt-2">
      {days.map((d) => {
        const today = d.key === todayKey;
        return (
          <div key={d.key} className="flex flex-1 flex-col items-center gap-1">
            <span className="font-display text-[11px] font-medium text-muted-foreground">{d.minutes ? `${Math.round((d.minutes / 60) * 10) / 10}h` : ""}</span>
            <div className="w-full rounded-md bg-muted" style={{ height: 96 }}>
              <div
                className={cn("w-full rounded-md", d.minutes > 240 ? "bg-destructive" : "bg-primary", !today && "opacity-75")}
                style={{ height: `${(d.minutes / max) * 100}%`, marginTop: `${96 - (d.minutes / max) * 96}px` }}
              />
            </div>
            <span className={cn("text-xs", today ? "font-semibold text-primary" : "text-muted-foreground")}>{format(d.day, "EEEEE")}</span>
          </div>
        );
      })}
    </div>
  );
}

function WeekStrip({ tasks, courseMap, onOpen, timeZone }: Ctx) {
  const todayKey = dateKeyInTimeZone(new Date(), timeZone);
  const [year, month, day] = todayKey.split("-").map(Number) as [number, number, number];
  const todayDate = new Date(year, month - 1, day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(todayDate), i));
  const byDay = calendarDays(tasks.filter((t) => t.status !== "done"), timeZone);
  const projected = projectRecurringOccurrences(tasks, days[0] ?? new Date(), days[days.length - 1] ?? new Date(), new Date(), timeZone);
  const projectedByDay = new Map<string, typeof projected>();
  for (const occurrence of projected) {
    const bucket = projectedByDay.get(occurrence.planned_date) ?? [];
    bucket.push(occurrence);
    projectedByDay.set(occurrence.planned_date, bucket);
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {days.map((d) => {
        const entry = byDay.get(toDateKey(d));
        const today = toDateKey(d) === todayKey;
        return (
          <div key={d.toISOString()} className={cn("min-h-24 rounded-xl bg-muted/50 p-2", today && "bg-accent/60 ring-1 ring-primary/40")}>
            <p className={cn("text-xs font-medium", today && "font-semibold text-primary")}>{format(d, "EEE d")}</p>
            {!!entry?.dueCount && <p className="font-display text-[11px] font-semibold text-destructive">{entry.dueCount} due</p>}
            <div className="mt-1 space-y-0.5">
              {entry?.work.map((t) => <CalendarTask key={`work-${t.id}`} task={t} course={t.course_id ? courseMap.get(t.course_id) : undefined} onOpen={onOpen} />)}
              {(projectedByDay.get(toDateKey(d)) ?? []).map(({ task, planned_date }) => (
                <button key={`projected-${task.id}-${planned_date}`} type="button" onClick={() => onOpen(task)} title="Projected recurring work — opens the series" className="projected-work-chip">
                  <span aria-hidden="true">↻</span><span className="truncate">{task.title}</span>
                </button>
              ))}
              {entry?.deadlines.map((t) => <CalendarTask key={`due-${t.id}`} task={t} course={t.course_id ? courseMap.get(t.course_id) : undefined} deadline onOpen={onOpen} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecentCourses({ courses }: { courses: Course[] }) {
  const recent = courses.filter((c) => !c.archived).sort((a, b) => (b.last_accessed_at ?? b.created_at).localeCompare(a.last_accessed_at ?? a.created_at)).slice(0, 4);
  if (!recent.length) return <p className="py-3 text-sm text-muted-foreground">No courses yet. <Link to="/courses" className="text-primary">Add one</Link></p>;
  return (
    <div className="grid grid-cols-2 gap-2">
      {recent.map((c) => (
        <Link key={c.id} to="/courses/$courseId" params={{ courseId: c.id }} className="flex items-center gap-2 rounded-xl border border-border p-2 transition-colors hover:bg-muted/60">
          <span className="grid size-8 place-items-center rounded-lg" style={{ background: `color-mix(in oklab, ${colorVar(c.color)} 16%, transparent)`, color: colorVar(c.color) }}><CourseIcon name={c.icon} className="size-4" /></span>
          <span className="truncate text-sm font-medium">{c.code || c.name}</span>
        </Link>
      ))}
    </div>
  );
}

function Gauge({ value, label, sub }: { value: number; label: string; sub: string }) {
  const id = "g" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const sweep = (circumference * 240) / 360;
  const progress = Math.max(0, Math.min(1, value));
  return (
    <div className="dashboard-summary-gauge">
      <div className="dashboard-summary-gauge-dial">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--primary)" /><stop offset="1" stopColor="var(--course-teal)" /></linearGradient></defs>
          <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" className="text-foreground/10" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${sweep} ${circumference}`} transform="rotate(150 50 50)" />
          <circle cx="50" cy="50" r={radius} fill="none" stroke={`url(#${id})`} strokeWidth="6" strokeLinecap="round" opacity={progress ? 1 : 0} strokeDasharray={`${sweep * progress} ${circumference}`} transform="rotate(150 50 50)" />
        </svg>
        <strong>{label}</strong>
      </div>
      <span>{sub}</span>
    </div>
  );
}
