import { Button } from "@/components/ui/button";
import { useMemo } from "react";
import { addDays, format, startOfWeek } from "date-fns";
import { CalendarTask } from "@/components/calendar-task";
import type { CalendarFileEvent } from "@/lib/calendar-file";
import type { Course, Task } from "@/lib/db";
import { projectRecurringOccurrences } from "@/lib/recurrence";
import { calendarDays, clockLabel, dateKeyInTimeZone, toDateKey } from "@/lib/task-utils";

export function PlannerAgenda({
  range,
  mode,
  tasks,
  courses,
  onOpen,
  weekStartsOn,
  timeZone,
  imported,
  onCreateFromEvent,
}: {
  range: Date;
  mode: "day" | "week";
  tasks: Task[];
  courses: Map<string, Course>;
  onOpen: (task: Task) => void;
  weekStartsOn: 0 | 1;
  timeZone: string;
  imported: CalendarFileEvent[];
  onCreateFromEvent: (event: CalendarFileEvent) => void;
}) {
  const first = mode === "week" ? startOfWeek(range, { weekStartsOn }) : range;
  const start = first.getTime();
  const today = dateKeyInTimeZone(new Date(), timeZone);
  const index = useMemo(() => calendarDays(tasks, timeZone), [tasks, timeZone]);
  const days = useMemo(() =>
    Array.from({ length: mode === "week" ? 7 : 1 }, (_, i) => addDays(new Date(start), i)),
    [start, mode],
  );
  const forecast = useMemo(() => {
    if (toDateKey(days.at(-1)!) < today) return new Map<string, { task: Task; planned_date: string }[]>();
    const rows = projectRecurringOccurrences(tasks, days[0]!, days.at(-1)!, new Date(), timeZone);
    return byDate(rows, (row) => row.planned_date);
  }, [tasks, days, timeZone, today]);
  const events = useMemo(() => byDate(imported, (event) =>
    event.startsAt ? dateKeyInTimeZone(new Date(event.startsAt), timeZone) : event.day,
  ), [imported, timeZone]);
  return (
    <div className="grid gap-3">
      {days.map((day) => {
        const key = toDateKey(day);
        const dayTasks = index.get(key);
        const ahead = forecast.get(key) ?? [];
        const external = events.get(key) ?? [];
        const hasItems = Boolean(
          dayTasks?.work.length || dayTasks?.deadlines.length || ahead.length || external.length,
        );
        return (
          <section
            key={key}
            aria-label={format(day, "EEEE, MMMM d")}
            className="grid min-w-0 gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <h2 className="text-base font-semibold">
              {format(day, "EEEE, MMM d")}
              {key === today && (
                <span className="ml-2 text-xs font-normal text-primary">Today</span>
              )}
            </h2>
            <div className="grid min-w-0 gap-2">
              {dayTasks?.deadlines.map((task) => (
                <CalendarTask
                  key={`deadline-${task.id}`}
                  task={task}
                  course={task.course_id ? courses.get(task.course_id) : undefined}
                  deadline
                  onOpen={onOpen}
                />
              ))}
              {dayTasks?.work.map((task) => (
                <CalendarTask
                  key={`work-${task.id}`}
                  task={task}
                  course={task.course_id ? courses.get(task.course_id) : undefined}
                  onOpen={onOpen}
                />
              ))}
              {ahead.map((item) => (
                <button
                  key={`projected-${item.task.id}-${key}`}
                  className="projected-work-chip"
                  onClick={() => onOpen(item.task)}
                >
                  <span>↻</span> {item.task.title} <span className="ml-auto">Projected work</span>
                </button>
              ))}
              {external.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm"
                >
                  <span className="min-w-0 break-words">{item.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {item.startsAt ? clockLabel(new Date(item.startsAt), timeZone) : "All day"} · Imported
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => onCreateFromEvent(item)}>
                    Create task
                  </Button>
                </div>
              ))}
              {!hasItems && <p className="text-sm text-muted-foreground">Nothing scheduled.</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function byDate<T>(items: T[], key: (item: T) => string) {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const day = key(item);
    const group = result.get(day);
    if (group) group.push(item);
    else result.set(day, [item]);
  }
  return result;
}
