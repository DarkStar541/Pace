import { addDays } from "date-fns";
import type { Task } from "@/lib/db";
import {
  dateKeyInTimeZone,
  dateTimeInTimeZoneToIso,
  parsePlanned,
  toDateKey,
  uniqueDeadlineTasks,
} from "@/lib/task-utils";

export type CalendarFileEvent = { id: string; title: string; day: string; startsAt: string | null };

const escape = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
const instant = (value: string) =>
  new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

function fold(line: string) {
  const encoder = new TextEncoder();
  const segments: string[] = [];
  let segment = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      segments.push(segment);
      segment = " ";
      bytes = 1;
    }
    segment += character;
    bytes += size;
  }
  return [...segments, segment].join("\r\n");
}

export function exportCalendar(tasks: Task[], now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pace//Planner//EN",
    "CALSCALE:GREGORIAN",
  ];
  const stamp = instant(now.toISOString());
  const add = (uid: string, title: string, date: string) =>
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escape(uid)}@pace`,
      `DTSTAMP:${stamp}`,
      date,
      `SUMMARY:${escape(title)}`,
      "END:VEVENT",
    );
  for (const task of tasks) {
    if (task.planned_date)
      add(
        `${task.id}-work`,
        `Work: ${task.title}`,
        `DTSTART;VALUE=DATE:${task.planned_date.replaceAll("-", "")}`,
      );
  }
  for (const task of uniqueDeadlineTasks(tasks)) {
    if (task.due_at)
      add(
        `${task.recurrence_parent_id ?? task.id}-${instant(task.due_at)}-due`,
        `Due: ${task.title}`,
        `DTSTART:${instant(task.due_at)}`,
      );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export async function importCalendar(
  text: string,
  timeZone: string,
  now = new Date(),
): Promise<{ events: CalendarFileEvent[]; recurring: number }> {
  const { default: ICAL } = await import("ical.js");
  const calendar = new ICAL.Component(ICAL.parse(text));
  if (calendar.name !== "vcalendar") throw new Error("Choose a valid iCalendar (.ics) file.");
  const components = calendar.getAllSubcomponents("vevent");
  if (components.length > 5000)
    throw new Error("Choose a calendar file with 5,000 events or fewer.");
  const events: CalendarFileEvent[] = [];
  const zones = new Map(
    calendar.getAllSubcomponents("vtimezone").map((component) => {
      const zone = new ICAL.Timezone({ component });
      return [zone.tzid, zone] as const;
    }),
  );
  const parsed = components.map((component) => new ICAL.Event(component));
  const exceptions = new Map<string, typeof parsed>();
  for (const event of parsed) {
    if (!event.isRecurrenceException()) continue;
    const items = exceptions.get(event.uid) ?? [];
    items.push(event);
    exceptions.set(event.uid, items);
  }
  const date = parsePlanned(dateKeyInTimeZone(now, timeZone)) ?? now;
  const lower = toDateKey(addDays(date, -31));
  const upper = toDateKey(addDays(date, 183));
  const keyOf = (start: InstanceType<typeof ICAL.Time>) =>
    `${String(start.year).padStart(4, "0")}-${String(start.month).padStart(2, "0")}-${String(start.day).padStart(2, "0")}`;

  function add(
    event: InstanceType<typeof ICAL.Event>,
    start: InstanceType<typeof ICAL.Time>,
    id: string,
  ) {
    if (event.component.getFirstPropertyValue("status") === "CANCELLED") return;
    const day = keyOf(start);
    const tzid = event.component.getFirstProperty("dtstart")?.getParameter("tzid");
    const time = `${String(start.hour).padStart(2, "0")}:${String(start.minute).padStart(2, "0")}`;
    let startsAt: string | null = null;
    if (!start.isDate) {
      const zone = typeof tzid === "string" ? zones.get(tzid) : undefined;
      if (zone) start.zone = zone;
      if (zone || start.zone === ICAL.Timezone.utcTimezone)
        startsAt = start.toJSDate().toISOString();
      else {
        try {
          startsAt = dateTimeInTimeZoneToIso(day, time, typeof tzid === "string" ? tzid : timeZone);
        } catch {
          startsAt = dateTimeInTimeZoneToIso(day, time, timeZone);
        }
      }
    }
    events.push({ id, title: (event.summary || "Untitled event").slice(0, 300), day, startsAt });
  }

  let recurring = 0;
  let remaining = 25_000;
  for (const [index, event] of parsed.entries()) {
    if (event.isRecurrenceException() || !event.startDate) continue;
    const id = `${event.uid || "event"}-${index}`;
    if (!event.isRecurring()) {
      add(event, event.startDate, id);
      continue;
    }
    for (const exception of exceptions.get(event.uid) ?? [])
      if (exception.startDate) event.relateException(exception);
    const expansion = event.iterator();
    while (remaining > 0) {
      remaining--;
      const next = expansion.next();
      if (!next || keyOf(next) > upper) break;
      const instance = event.getOccurrenceDetails(next);
      const day = keyOf(instance.startDate);
      if (day >= lower && day <= upper)
        add(instance.item, instance.startDate, `${id}-${next.toString()}`);
    }
    if (remaining === 0) recurring++;
  }
  return { events, recurring };
}
