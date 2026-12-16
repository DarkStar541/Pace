import { addDays, format, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, Download, Upload } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { PlannerAgenda } from "@/components/planner-agenda";
import { HelpHint } from "@/components/help-hint";
import { useScrollToLoadedSection } from "@/hooks/use-scroll-to-loaded-section";
import { exportCalendar, importCalendar, type CalendarFileEvent } from "@/lib/calendar-file";
import { dateKeyInTimeZone, parsePlanned } from "@/lib/task-utils";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CalendarView } from "@/components/task-views";
import { LazyTaskDialog } from "@/components/lazy-task-dialog";
import { useCourses, useProfile, useTasks, type Task } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { QueryState } from "@/components/query-state";

export const Route = createFileRoute("/_authenticated/calendar")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Calendar — Pace" },
      { name: "description", content: "See your assignments and planned work across the coming weeks and months." },
    ],
  }),
  component: CalendarPage,
});

function CalendarPage() {
  const tasksQuery = useTasks();
  const coursesQuery = useCourses();
  const profileQuery = useProfile();
  const { data: tasks = [] } = tasksQuery;
  const { data: courses = [] } = coursesQuery;
  const { data: profile } = profileQuery;
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [selectedDay, setSelectedDay] = useState<Date>();
  const [imported, setImported] = useState<CalendarFileEvent[]>([]);
  const importInput = useRef<HTMLInputElement>(null);
  const timeZone = profile?.timezone ?? "UTC";
  const today = parsePlanned(dateKeyInTimeZone(new Date(), timeZone)) ?? new Date();
  const range = selectedDay ?? today;
  const weekStartsOn = profile?.week_starts_on === 0 ? 0 : 1;
  const [showCompleted, setShowCompleted] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [calendarDraft, setCalendarDraft] = useState<CalendarFileEvent | null>(null);
  const courseMap = useMemo(() => new Map(courses.map((course) => [course.id, course])), [courses]);
  const visibleTasks = useMemo(
    () => tasks.filter((task) => showCompleted || task.status !== "done"),
    [tasks, showCompleted],
  );

  const loading = tasksQuery.isLoading || coursesQuery.isLoading || profileQuery.isLoading;
  useScrollToLoadedSection(loading);
  if (loading) return <QueryState loading loadingLabel="Loading your calendar…" />;
  const queryError = tasksQuery.error ?? coursesQuery.error ?? profileQuery.error;
  if (queryError) return <QueryState error={queryError} onRetry={() => { void Promise.all([tasksQuery.refetch(), coursesQuery.refetch(), profileQuery.refetch()]); }} />;

  async function openCalendarFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5_000_000) { toast.error("Choose a calendar file smaller than 5 MB."); return; }
    try {
      const result = await importCalendar(await file.text(), timeZone);
      setImported(result.events);
      if (view === "month") setView("week");
      toast.success(`${result.events.length} events opened${result.recurring ? ` · ${result.recurring} series reached the import limit` : ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't open this calendar.");
    }
  }

  function downloadCalendar() {
    const url = URL.createObjectURL(new Blob([exportCalendar(visibleTasks)], { type: "text/calendar;charset=utf-8" }));
    const download = document.createElement("a");
    download.href = url;
    download.download = "pace-planner.ics";
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div>
      <div className="page-intro mb-6 flex flex-wrap items-end gap-3 border-b border-border/70 pb-6">
        <div className="mr-auto">
          <p className="overline-label mb-2">LONG-TERM VIEW</p>
          <h1 className="text-5xl font-semibold">Calendar<span className="text-primary">.</span></h1>
          <p className="mt-2 text-sm text-muted-foreground">See deadlines and planned work by day, week, or month.</p>
        </div>
        <Button variant={showCompleted ? "default" : "outline"} size="sm" onClick={() => setShowCompleted((value) => !value)} aria-pressed={showCompleted}>
          {showCompleted ? "Hide completed" : "Show completed"}
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap justify-between gap-3">
        <div className="flex flex-wrap gap-1" aria-label="Calendar view">
          {(["day", "week", "month"] as const).map((option) => (
            <Button key={option} size="sm" variant={view === option ? "secondary" : "ghost"} className="capitalize" aria-pressed={view === option} onClick={() => setView(option)}>{option}</Button>
          ))}
        </div>
        <div id="calendar-files" className="flex scroll-mt-4 flex-wrap items-center gap-2">
          <input ref={importInput} type="file" accept=".ics,text/calendar" hidden onChange={(event) => {
            void openCalendarFile(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }} />
          <Button variant="outline" size="sm" onClick={() => importInput.current?.click()}><Upload className="size-4" /> Open .ics</Button>
          <Button variant="outline" size="sm" onClick={downloadCalendar}><Download className="size-4" /> Export .ics</Button>
          <HelpHint label="calendar files">
            An .ics file is a snapshot from another calendar. View it in Day or Week and choose individual events to save as tasks. Export downloads a snapshot of your Pace planner.
          </HelpHint>
        </div>
      </div>
      {!!imported.length && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{imported.length} calendar events open on this page. Imported events appear in Day and Week. Repeating events are shown from the past month through the next six months.</span>
          <Button variant="ghost" size="sm" onClick={() => setImported([])}>Remove overlay</Button>
        </div>
      )}
      {view === "month" ? (
        <CalendarView tasks={visibleTasks} courses={courseMap} onOpen={setEditing} weekStartsOn={weekStartsOn} timeZone={timeZone} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Button size="icon" variant="outline" aria-label={`Previous ${view}`} onClick={() => setSelectedDay(addDays(range, view === "day" ? -1 : -7))}><ChevronLeft className="size-4" /></Button>
            <Button size="icon" variant="outline" aria-label={`Next ${view}`} onClick={() => setSelectedDay(addDays(range, view === "day" ? 1 : 7))}><ChevronRight className="size-4" /></Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedDay(undefined)}>Today</Button>
            <span className="text-sm font-medium" aria-live="polite">{view === "week" ? "Week of " : ""}{format(view === "week" ? startOfWeek(range, { weekStartsOn }) : range, "MMMM d, yyyy")}</span>
          </div>
          <PlannerAgenda mode={view} range={range} tasks={visibleTasks} courses={courseMap} onOpen={setEditing} weekStartsOn={weekStartsOn} timeZone={timeZone} imported={imported} onCreateFromEvent={setCalendarDraft} />
        </>
      )}
      {(editing || calendarDraft) && (
        <LazyTaskDialog
          open={true}
          onOpenChange={(open) => { if (!open) { setEditing(null); setCalendarDraft(null); } }}
          task={editing}
          {...(calendarDraft ? { defaults: { title: calendarDraft.title, due_at: calendarDraft.startsAt, planned_date: calendarDraft.startsAt ? null : calendarDraft.day } } : {})}
        />
      )}
    </div>
  );
}
