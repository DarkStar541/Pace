import { casual } from "chrono-node";
import { addDays } from "date-fns";
import type { Course, TaskInsert } from "@/lib/db";
import { RECURRENCE_OPTIONS } from "@/lib/recurrence";
import {
  dateKeyInTimeZone,
  dateTimeInTimeZoneToIso,
  parsePlanned,
  toDateKey,
} from "@/lib/task-utils";

export type CaptureCourse = Pick<Course, "id" | "name" | "code" | "aliases" | "archived">;

export type CaptureDraft = {
  title: string;
  description: string;
  courseId: string;
  courseUnresolved: boolean;
  dueDate: string;
  dueTime: string;
  plannedDate: string;
  estimatedMinutes: number | null;
  recurrenceEnd: string;
  taskType: string;
  priority: string;
  recurrence: (typeof RECURRENCE_OPTIONS)[number]["id"];
  recurrenceInterval: number;
  recurrenceDays: number[];
  warning: string;
};

const dayNames = [
  "sun(?:day)?",
  "mon(?:day)?",
  "tue(?:sday)?",
  "wed(?:nesday)?",
  "thu(?:rsday)?",
  "fri(?:day)?",
  "sat(?:urday)?",
];
const weekdays = dayNames.join("|");
const dayPattern = new RegExp(`^(?:${weekdays})$`, "i");
const weeklyPattern = new RegExp(
  `\\b(?:every|each)\\s+((?:${weekdays})(?:(?:,\\s*|\\s+(?:and|&)\\s+)(?:${weekdays}))*)\\b`,
  "i",
);
const repeatPattern =
  /\b(?:every|each)\s+(?:(\d{1,3})\s+)?(weekdays?|days?|weeks?|months?|years?)\b/i;
const durationPattern =
  /\b(?:(?:for|estimate(?:d)?|takes?|about)\s+)?(\d{1,4}(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b(?:\s*(\d{1,2})\s*(?:minutes?|mins?|m)\b)?/i;
const priorityPattern =
  /\b(?:(low|medium|high|urgent)\s+priority|priority\s+(low|medium|high|urgent)|asap|urgent)\b/i;
const workPrefix =
  /\b(?:work(?:\s+on)?(?:\s+it)?(?:\s+on)?|plan(?:ned)?(?:\s+for)?|start(?:ing)?(?:\s+on)?)\s*$/i;
const duePrefix = /\b(?:due(?:\s+(?:on|by))?|by|deadline(?:\s+(?:on|is))?)\s*$/i;
const endPrefix = /\b(?:until|through)\s*$/i;
const headMarker =
  /\b(?:due(?:\s+(?:on|by))?|by|on|deadline(?:\s+(?:on|is))?|work(?:\s+on)?(?:\s+it)?(?:\s+on)?|plan(?:ned)?(?:\s+for)?|start(?:ing)?(?:\s+on)?|until|through)\s*$/i;

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const pad = (value: number) => String(value).padStart(2, "0");

export function matchingCaptureCourses(value: string, courses: CaptureCourse[], exact = false) {
  const normalized = normalize(value);
  if (!normalized) return [];
  return courses.filter(
    (course) =>
      !course.archived &&
      [course.name, course.code, ...course.aliases].some((alias) => {
        const term = alias ? normalize(alias) : "";
        return exact
          ? term === normalized
          : term.length >= 2 && ` ${normalized} `.includes(` ${term} `);
      }),
  );
}

export function splitCapture(text: string) {
  const parts = text
    .split(
      /\r?\n|;|,\s+(?=(?:finish|study|submit|read|write|review|complete|do|prepare|practice)\b)/i,
    )
    .map((item) => item.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim())
    .filter(Boolean);
  if (parts.length > 20) throw new Error("Review up to 20 tasks at a time.");
  return parts;
}

function recurrenceOf(item: string) {
  const byDays = item.match(weeklyPattern);
  if (byDays && byDays[1]) {
    const days = byDays[1]
      .split(/,\s*|\s+(?:and|&)\s+/i)
      .filter((day) => dayPattern.test(day))
      .map((day) => dayNames.findIndex((pattern) => new RegExp(`^${pattern}$`, "i").test(day)));
    return { recurrence: "weekly", interval: 1, days: [...new Set(days)], match: byDays } as const;
  }
  const match = item.match(repeatPattern);
  const unit = match?.[2]?.toLowerCase() ?? "";
  const recurrence: CaptureDraft["recurrence"] = unit.startsWith("weekday")
    ? "weekdays"
    : unit.startsWith("day")
      ? "daily"
      : unit.startsWith("week")
        ? "weekly"
        : unit.startsWith("month")
          ? "monthly"
          : unit.startsWith("year")
            ? "yearly"
            : "none";
  return { recurrence, interval: Number(match?.[1]) || 1, days: [], match };
}

export function captureWarning(
  draft: Pick<CaptureDraft, "courseUnresolved" | "recurrence" | "plannedDate" | "dueDate">,
) {
  if (draft.courseUnresolved) return "Multiple or uncertain course matches. Choose a course.";
  if (draft.recurrence !== "none" && !draft.plannedDate)
    return "Choose the first work date for this repeating task.";
  if (!draft.dueDate && !draft.plannedDate) return "No date found. Add one if needed.";
  return "";
}

export function buildCaptureDrafts(
  text: string,
  courses: CaptureCourse[],
  timeZone: string,
  now = new Date(),
  defaults: { priority?: string | undefined; estimatedMinutes?: number | undefined } = {},
): CaptureDraft[] {
  const reference = parsePlanned(dateKeyInTimeZone(now, timeZone)) ?? now;
  return splitCapture(text).map((item) => {
    const rule = recurrenceOf(item);
    const duration = item.match(durationPattern);
    const priority = item.match(priorityPattern);
    let titleEnd = item.length;
    let dueDate = "";
    let dueTime = "";
    let plannedDate = "";
    let recurrenceEnd = "";
    if (duration && (duration.index ?? 0) > 0) titleEnd = Math.min(titleEnd, duration.index!);
    if (priority && (priority.index ?? 0) > 0) titleEnd = Math.min(titleEnd, priority.index!);
    // Keep offsets stable while preventing recurring weekdays from being read as deadlines.
    let datedText = item;
    for (const match of [rule.match, duration, priority]) {
      if (match?.index === undefined) continue;
      if (match === rule.match) titleEnd = Math.min(titleEnd, match.index);
      datedText =
        datedText.slice(0, match.index) +
        " ".repeat(match[0].length) +
        datedText.slice(match.index + match[0].length);
    }
    const dates = casual.parse(datedText, reference, { forwardDate: true });
    let previousEnd = 0;
    for (const match of dates) {
      const prefix = datedText.slice(previousEnd, match.index);
      const day = toDateKey(match.start.date());
      const start = (headMarker.exec(prefix)?.index ?? prefix.length) + previousEnd;
      if (start > 0) titleEnd = Math.min(start, titleEnd);
      previousEnd = match.index + match.text.length;
      if (rule.recurrence !== "none" && endPrefix.test(prefix)) {
        recurrenceEnd = day;
      } else if (workPrefix.test(prefix)) {
        plannedDate = day;
      } else if (!dueDate || duePrefix.test(prefix)) {
        dueDate = day;
        dueTime = match.start.isCertain("hour")
          ? `${pad(match.start.get("hour") ?? 0)}:${pad(match.start.get("minute") ?? 0)}`
          : "";
      }
      if (rule.recurrence !== "none" && match.end && /\b(?:until|through)\b/i.test(match.text))
        recurrenceEnd = toDateKey(match.end.date());
    }
    if (!plannedDate && (rule.days.length || rule.recurrence === "weekdays")) {
      const days: readonly number[] = rule.days.length ? rule.days : [1, 2, 3, 4, 5];
      for (let i = 0; i < 7; i++) {
        const candidate = addDays(reference, i);
        if (days.includes(candidate.getDay())) {
          plannedDate = toDateKey(candidate);
          break;
        }
      }
    }
    const limit = /^\s*(?:urgent|asap|(?:low|medium|high|urgent) priority)\W+/i;
    const title = (
      item
        .slice(0, titleEnd)
        .replace(limit, "")
        .trim()
        .replace(/[,\s]+$/, "") || item
    ).slice(0, 300);
    const matches = matchingCaptureCourses(title, courses);
    const taskType = /\bquiz\b/i.test(title)
      ? "quiz"
      : /\b(?:test|exam)\b/i.test(title)
        ? "exam"
        : /\b(?:essay|paper)\b/i.test(title)
          ? "essay"
          : /\blab\b/i.test(title)
            ? "lab"
            : /\bproject\b/i.test(title)
              ? "project"
              : /\bhomework\b/i.test(title)
                ? "homework"
                : /\b(?:study|review|practice)\b/i.test(title)
                  ? "study"
                  : /\bread(?:ing)?\b/i.test(title)
                    ? "reading"
                    : "assignment";
    const estimated =
      duration?.[1] && duration[2]
        ? Math.round(
            Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1) + Number(duration[3] ?? 0),
          )
        : (defaults.estimatedMinutes ?? null);
    const draft: CaptureDraft = {
      title,
      description: "",
      courseId: matches.length === 1 ? matches[0]!.id : "",
      courseUnresolved: matches.length > 1,
      dueDate,
      dueTime,
      plannedDate,
      estimatedMinutes: estimated === null ? null : Math.min(estimated, 10000),
      recurrenceEnd,
      taskType,
      priority:
        (priority?.[1] ?? priority?.[2])?.toLowerCase() ??
        (priority ? "urgent" : (defaults.priority ?? "medium")),
      recurrence: rule.recurrence,
      recurrenceInterval: Math.min(365, rule.interval),
      recurrenceDays: [...rule.days],
      warning: "",
    };
    return { ...draft, warning: captureWarning(draft) };
  });
}

export function draftsToTaskRows(
  drafts: (CaptureDraft & { id: string })[],
  timeZone: string,
): TaskInsert[] {
  return drafts.map((draft, index) => {
    const label = `Task ${index + 1}`;
    if (!draft.title.trim()) throw new Error(`${label} needs a title.`);
    if (draft.courseUnresolved) throw new Error(`Choose the course for task ${index + 1}.`);
    if (draft.recurrence !== "none") {
      if (!draft.plannedDate) throw new Error(`${label} needs a first work date.`);
      const end = draft.recurrenceEnd || draft.dueDate;
      if (!end || end < draft.plannedDate)
        throw new Error(`${label} needs a repeat end on or after its first work date.`);
    }
    return {
      id: draft.id,
      title: draft.title.trim(),
      description: draft.description.trim() || null,
      course_id: draft.courseId || null,
      due_at: draft.dueDate
        ? dateTimeInTimeZoneToIso(draft.dueDate, draft.dueTime || "23:59", timeZone)
        : null,
      planned_date: draft.plannedDate || null,
      task_type: draft.taskType,
      priority: draft.priority,
      estimated_minutes: draft.estimatedMinutes,
      recurrence: draft.recurrence,
      recurrence_interval: draft.recurrence === "none" ? 1 : draft.recurrenceInterval,
      recurrence_days:
        draft.recurrence === "weekly" && draft.recurrenceDays.length ? draft.recurrenceDays : null,
      recurrence_end: draft.recurrence === "none" ? null : draft.recurrenceEnd || null,
    };
  });
}
