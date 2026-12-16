// Pure date/task helpers. "Due" = actual deadline; "planned" = day the student intends to work on it.
import { addDays, format, isBefore, startOfWeek } from "date-fns";

export type TaskLike = {
  status: string;
  due_at: string | null;
  planned_date: string | null;
  estimated_minutes?: number | null;
  task_type?: string;
  id?: string;
  recurrence_parent_id?: string | null;
  completed_at?: string | null;
};

export const isDone = (t: TaskLike) => t.status === "done";

/** Planned dates are calendar days (no time). Parse as local date. */
export function parsePlanned(d: string | null): Date | null {
  if (!d) return null;
  const [y = 1970, m = 1, day = 1] = d.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, day);
}

export const toDateKey = (d: Date) => format(d, "yyyy-MM-dd");
// Each formatter keeps only the most recently used zone. Constructing Intl
// objects per task dominates calendar and dashboard work on large accounts.
function zonedFormat(locale: string | undefined, options: Intl.DateTimeFormatOptions) {
  let cached: { zone: string; formatter: Intl.DateTimeFormat } | undefined;
  return (zone: string) => {
    if (cached?.zone !== zone) {
      cached = { zone, formatter: new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }) };
    }
    return cached.formatter;
  };
}
const calendarFields = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
const dayFormatter = zonedFormat("en-CA", calendarFields);
const inputFormatter = zonedFormat("en-CA", {
  ...calendarFields, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const hourFormatter = zonedFormat("en-US", { hour: "numeric", hourCycle: "h23" });
const clockFormatter = zonedFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function clockLabel(date: Date, timeZone?: string | null) {
  if (timeZone) {
    try { return clockFormatter(timeZone).format(date); } catch { /* Invalid saved zone. */ }
  }
  return format(date, "p");
}

/** Read the local hour in the student's saved time zone. */
export function hourInTimeZone(date: Date, timeZone?: string | null): number {
  if (!timeZone) return date.getHours();
  try {
    return Number(hourFormatter(timeZone).format(date));
  } catch {
    return date.getHours();
  }
}

/** Convert an ISO instant into date/time input values in the saved IANA time zone. */
export function dateTimeInputInTimeZone(iso: string, timeZone?: string | null) {
  const date = new Date(iso);
  if (!timeZone) return { date: format(date, "yyyy-MM-dd"), time: format(date, "HH:mm") };
  try {
    const parts = inputFormatter(timeZone).formatToParts(date);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
  } catch {
    return { date: format(date, "yyyy-MM-dd"), time: format(date, "HH:mm") };
  }
}

/** Interpret a date/time input as wall-clock time in the saved IANA time zone. */
export function dateTimeInTimeZoneToIso(dateKey: string, time: string, timeZone?: string | null): string {
  if (!timeZone) return new Date(`${dateKey}T${time || "23:59"}`).toISOString();
  const [year, month, day] = dateKey.split("-").map(Number) as [number, number, number];
  const [hour, minute] = (time || "23:59").split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = target;
  try {
    const formatter = inputFormatter(timeZone);
    for (let attempt = 0; attempt < 5; attempt++) {
      const parts = formatter.formatToParts(new Date(candidate));
      const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      const represented = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
      const delta = represented - target;
      if (delta === 0) break;
      candidate -= delta;
    }
  } catch {
    candidate = new Date(`${dateKey}T${time || "23:59"}`).getTime();
  }
  return new Date(candidate).toISOString();
}


/** Format an instant as a calendar date in the student's saved IANA time zone. */
export function dateKeyInTimeZone(date: Date, timeZone?: string | null): string {
  if (!timeZone) return toDateKey(date);
  try {
    const parts = dayFormatter(timeZone).formatToParts(date);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    // A stale/invalid saved zone must not break the calendar.
    return toDateKey(date);
  }
}

/** Independent calendar channels: a deadline is never a work-session banner. */
export function calendarDays<T extends TaskLike>(tasks: T[], timeZone?: string | null) {
  const days = new Map<string, { work: T[]; deadlines: T[]; dueCount: number }>();
  const day = (key: string) => {
    let entry = days.get(key);
    if (!entry) {
      entry = { work: [], deadlines: [], dueCount: 0 };
      days.set(key, entry);
    }
    return entry;
  };
  for (const task of tasks) {
    if (task.planned_date) day(task.planned_date).work.push(task);
  }
  for (const task of uniqueDeadlineTasks(tasks)) {
    const entry = day(dateKeyInTimeZone(new Date(task.due_at!), timeZone));
    entry.deadlines.push(task);
    if (!isDone(task)) entry.dueCount++;
  }
  return days;
}

/** Return one actionable deadline row per task/recurring-series deadline. */
export function uniqueDeadlineTasks<T extends TaskLike>(tasks: T[]): T[] {
  const deadlines = new Map<string, T>();
  let unkeyed = 0;
  for (const task of tasks) {
    if (!task.due_at) continue;
    const seriesId = task.recurrence_parent_id ?? task.id;
    const key = seriesId ? `${seriesId}|${task.due_at}` : `unkeyed-${unkeyed++}`;
    const previous = deadlines.get(key);
    if (!previous || (isDone(previous) && !isDone(task))) deadlines.set(key, task);
  }
  return [...deadlines.values()];
}

export function isOverdue(t: TaskLike, now = new Date()) {
  return !isDone(t) && !!t.due_at && isBefore(new Date(t.due_at), now);
}

function scheduledByToday(task: TaskLike, key: string, timeZone?: string | null) {
  return task.planned_date
    ? task.planned_date <= key
    : !!task.due_at && dateKeyInTimeZone(new Date(task.due_at), timeZone) === key;
}

/** Carry open planned work forward until its deadline passes. */
export function isForToday(t: TaskLike, now = new Date(), timeZone?: string | null) {
  return !isDone(t) && !isOverdue(t, now) && scheduledByToday(t, dateKeyInTimeZone(now, timeZone), timeZone);
}

export function todayProgress(tasks: TaskLike[], now = new Date(), timeZone?: string | null) {
  const key = dateKeyInTimeZone(now, timeZone);
  let completed = 0;
  let remaining = 0;
  for (const task of tasks) {
    if (!scheduledByToday(task, key, timeZone)) continue;
    if (isDone(task)) {
      if (task.completed_at && dateKeyInTimeZone(new Date(task.completed_at), timeZone) === key) completed++;
    } else if (!isOverdue(task, now)) remaining++;
  }
  const total = completed + remaining;
  return { completed, remaining, total, completionRatio: total ? completed / total : 0, remainingRatio: total ? remaining / total : 0 };
}

/** Compute the end of the calendar window once for a whole task list. */
export function upcomingWindow(days: number, now: Date, timeZone?: string | null) {
  const today = parsePlanned(dateKeyInTimeZone(now, timeZone))!;
  const endDay = toDateKey(addDays(today, days + 1));
  const end = Date.parse(dateTimeInTimeZoneToIso(endDay, "00:00", timeZone));
  const start = now.getTime();
  return (task: TaskLike) => {
    if (isDone(task) || !task.due_at) return false;
    const due = Date.parse(task.due_at);
    return due >= start && due < end;
  };
}

export function isUpcoming(t: TaskLike, days = 7, now = new Date(), timeZone?: string | null) {
  return upcomingWindow(days, now, timeZone)(t);
}

/** The day a task is scheduled on a calendar/workload: planned date wins, otherwise due date. */
export function workDay(t: TaskLike, timeZone?: string | null): Date | null {
  return parsePlanned(t.planned_date) ?? (t.due_at ? parsePlanned(dateKeyInTimeZone(new Date(t.due_at), timeZone)) : null);
}

/** Minutes of open work per day for the week containing now. */
export function weeklyWorkload(tasks: TaskLike[], now = new Date(), weekStartsOn: 0 | 1 = 1, fallbackMinutes = 60, timeZone?: string | null) {
  const calendarToday = parsePlanned(dateKeyInTimeZone(now, timeZone)) ?? now;
  const start = startOfWeek(calendarToday, { weekStartsOn });
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(start, i);
    return { day, key: toDateKey(day), minutes: 0 };
  });
  const index = new Map(days.map((day) => [day.key, day]));
  for (const task of tasks) {
    if (isDone(task)) continue;
    const key = task.planned_date ?? (task.due_at && dateKeyInTimeZone(new Date(task.due_at), timeZone));
    const entry = key ? index.get(key) : undefined;
    if (entry) entry.minutes += task.estimated_minutes ?? fallbackMinutes;
  }
  return days;
}
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const STATUSES = ["todo", "in_progress", "done"] as const;
export const STATUS_LABEL: Record<string, string> = { todo: "To do", in_progress: "In progress", done: "Done" };
export const TASK_TYPES = ["assignment", "homework", "exam", "quiz", "lab", "reading", "essay", "project", "study", "other"] as const;
export const RECURRENCES = ["none", "daily", "weekly", "biweekly", "monthly"] as const;

/** Next due/planned dates when a recurring task is completed. */
export function nextOccurrence(recurrence: string, date: Date): Date | null {
  switch (recurrence) {
    case "daily": return addDays(date, 1);
    case "weekly": return addDays(date, 7);
    case "biweekly": return addDays(date, 14);
    case "monthly": { const d = new Date(date); d.setMonth(d.getMonth() + 1); return d; }
    default: return null;
  }
}

export type TaskCommand = { action: "edit" | "delete" | "complete"; title: string };

export function readTaskCommand(text: string): TaskCommand | null {
  if (/[\r\n;]/.test(text.trim())) return null;
  const query = text.trim();
  const edit = query.match(/^(edit|delete)\s+(.+)$/i);
  const done = edit ? null : query.match(/^mark\s+(.+?)\s+(?:as\s+)?(?:complete|done)$/i);
  const title = (edit?.[2] ?? done?.[1] ?? "")
    .trim()
    .replace(/^[“"']|[”"']$/g, "")
    .trim();
  if (!title) return null;
  const action = edit?.[1]?.toLowerCase() === "edit" ? "edit" : edit ? "delete" : "complete";
  return { action, title };
}
