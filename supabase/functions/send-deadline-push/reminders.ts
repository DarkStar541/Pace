// Pure reminder rules for the background (site-closed) notification worker.
//
// Kept free of Deno, network and Supabase imports so the same functions run in
// the edge function and in the vitest suite under src/test.
//
// Three kinds of reminder:
//   digest  — once a day at the profile-local digest hour: today's plan, due
//             today, overdue.
//   planned — once a day at the profile-local planned hour: what is still
//             planned for today and open.
//   due     — per task, once per profile-local day, while the deadline is
//             inside the next 24 hours and the user is awake.

export type ReminderKind = "digest" | "planned" | "due";

export type ReminderTask = {
  id: string;
  title: string;
  status: string;
  due_at: string | null;
  planned_date: string | null;
};

export type ReminderSettings = {
  digest_enabled: boolean;
  digest_hour: number;
  planned_enabled: boolean;
  planned_hour: number;
  due_enabled: boolean;
  email_fallback: boolean;
};

export type Reminder = {
  kind: ReminderKind;
  /** Unique per delivery attempt set; the database uses it to send once only. */
  dedupeKey: string;
  title: string;
  body: string;
  url: string;
  tag: string;
};

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  digest_enabled: true,
  digest_hour: 7,
  planned_enabled: true,
  planned_hour: 17,
  due_enabled: true,
  email_fallback: false,
};

/** Quiet hours: task nudges never arrive outside this profile-local window. */
const WAKING_START = 8;
const WAKING_END = 23;
const DUE_LEAD_HOURS = 24;
const HOUR_MS = 3_600_000;

const isOpen = (task: ReminderTask) => task.status !== "done";

function parts(now: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const list = formatter.formatToParts(now);
  const part = (type: string) => list.find((item) => item.type === type)?.value ?? "";
  return {
    dateKey: `${part("year")}-${part("month")}-${part("day")}`,
    // Some runtimes report midnight as 24 with h23; fold it back to 0.
    hour: Number(part("hour")) % 24,
    minute: Number(part("minute")),
  };
}

/** Profile-local calendar day (YYYY-MM-DD) and hour (0-23) for an instant. */
export function localClock(now: Date, timeZone: string) {
  try {
    return parts(now, timeZone);
  } catch {
    // A stale or unknown saved zone must not silence reminders for everyone.
    return parts(now, "UTC");
  }
}

function localTimeLabel(instant: Date, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(instant);
  } catch {
    return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(instant);
  }
}

function leadLabel(ms: number) {
  const hours = Math.round(ms / HOUR_MS);
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function listTitles(tasks: ReminderTask[], limit = 3) {
  const titles = tasks.slice(0, limit).map((task) => task.title);
  const rest = tasks.length - titles.length;
  if (rest > 0) titles.push(`and ${rest} more`);
  return titles.join(", ");
}

/**
 * Deadlines inside the next 24 hours, one nudge per task per profile-local day,
 * only while the user is awake.
 */
export function dueReminders(
  tasks: ReminderTask[],
  now: Date,
  timeZone: string,
  settings: ReminderSettings = DEFAULT_REMINDER_SETTINGS,
): Reminder[] {
  if (!settings.due_enabled) return [];
  const { dateKey, hour } = localClock(now, timeZone);
  if (hour < WAKING_START || hour >= WAKING_END) return [];
  const start = now.getTime();
  const limit = start + DUE_LEAD_HOURS * HOUR_MS;
  const reminders: Reminder[] = [];
  for (const task of tasks) {
    if (!isOpen(task) || !task.due_at) continue;
    const due = Date.parse(task.due_at);
    if (!Number.isFinite(due) || due <= start || due > limit) continue;
    reminders.push({
      kind: "due",
      dedupeKey: `due:${task.id}:${dateKey}`,
      title: "Due soon",
      body: `${task.title} is due in ${leadLabel(due - start)} (${localTimeLabel(new Date(due), timeZone)}).`,
      url: "/tasks",
      tag: `pace-due-${task.id}`,
    });
  }
  // Closest deadline first, so a long list stays useful.
  return reminders.sort((a, b) => a.dedupeKey.localeCompare(b.dedupeKey));
}

/** One afternoon nudge listing what is still planned for today. */
export function plannedReminder(
  tasks: ReminderTask[],
  now: Date,
  timeZone: string,
  settings: ReminderSettings = DEFAULT_REMINDER_SETTINGS,
): Reminder | null {
  if (!settings.planned_enabled) return null;
  const { dateKey, hour } = localClock(now, timeZone);
  if (hour !== settings.planned_hour) return null;
  const planned = tasks.filter((task) => isOpen(task) && task.planned_date === dateKey);
  const [first] = planned;
  if (!first) return null;
  return {
    kind: "planned",
    dedupeKey: `planned:${dateKey}`,
    title: planned.length === 1 ? "1 task planned today" : `${planned.length} tasks planned today`,
    body:
      planned.length === 1
        ? `Still to do: ${first.title}.`
        : `Still to do: ${listTitles(planned)}.`,
    url: "/dashboard",
    tag: "pace-planned",
  };
}

/** Morning summary: today's plan, deadlines today and anything overdue. */
export function digestReminder(
  tasks: ReminderTask[],
  now: Date,
  timeZone: string,
  settings: ReminderSettings = DEFAULT_REMINDER_SETTINGS,
): Reminder | null {
  if (!settings.digest_enabled) return null;
  const { dateKey, hour } = localClock(now, timeZone);
  if (hour !== settings.digest_hour) return null;

  const open = tasks.filter(isOpen);
  const planned = open.filter((task) => task.planned_date === dateKey).length;
  let dueToday = 0;
  let overdue = 0;
  for (const task of open) {
    if (!task.due_at) continue;
    const due = new Date(task.due_at);
    if (!Number.isFinite(due.getTime())) continue;
    const dueDay = localClock(due, timeZone).dateKey;
    if (dueDay === dateKey) dueToday++;
    else if (dueDay < dateKey) overdue++;
  }
  if (!planned && !dueToday && !overdue) return null;

  const counts: string[] = [];
  if (planned) counts.push(`${planned} planned`);
  if (dueToday) counts.push(`${dueToday} due today`);
  if (overdue) counts.push(`${overdue} overdue`);
  return {
    kind: "digest",
    dedupeKey: `digest:${dateKey}`,
    title: "Your day at a glance",
    body: `${counts.join(" · ")}.`,
    url: "/dashboard",
    tag: "pace-digest",
  };
}

/** Every reminder this user should receive on this tick. */
export function remindersForUser(
  tasks: ReminderTask[],
  now: Date,
  timeZone: string,
  settings: ReminderSettings = DEFAULT_REMINDER_SETTINGS,
): Reminder[] {
  const list: Reminder[] = [];
  const digest = digestReminder(tasks, now, timeZone, settings);
  if (digest) list.push(digest);
  const planned = plannedReminder(tasks, now, timeZone, settings);
  if (planned) list.push(planned);
  list.push(...dueReminders(tasks, now, timeZone, settings));
  return list;
}
