import { casual } from "chrono-node";
import type { Course } from "@/lib/db";
import { dateKeyInTimeZone, parsePlanned, toDateKey } from "@/lib/task-utils";

export type CaptureDraft = {
  title: string;
  courseId: string;
  dueDate: string;
  dueTime: string;
  plannedDate: string;
  recurrenceEnd: string;
  taskType: string;
  priority: string;
  recurrence: "none" | "daily" | "weekly" | "monthly";
  warning: string;
};

const weekdays = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const dateLead = new RegExp(
  `\\s+(?=(?:by|due|work on|planned for|on)\\s|(?:next\\s+|this\\s+)?(?:${weekdays}|today|tomorrow)\\b|every\\s)`,
  "i",
);
const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const pad = (value: number) => String(value).padStart(2, "0");

export function buildCaptureDrafts(
  text: string,
  courses: Course[],
  timeZone: string,
  now = new Date(),
): CaptureDraft[] {
  const reference = parsePlanned(dateKeyInTimeZone(now, timeZone)) ?? now;
  const parts = text
    .split(
      /\r?\n|;|,\s+(?=(?:finish|study|submit|read|write|review|complete|do|prepare|practice)\b)/i,
    )
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
  return parts.map((item) => {
    const matches = casual.parse(item, reference, { forwardDate: true });
    let dueDate = "";
    let dueTime = "";
    let plannedDate = "";
    let recurrenceEnd = "";
    const repeats = /\b(?:every|each)\b/i.test(item);
    for (const [index, match] of matches.entries()) {
      const prefix = item.slice(
        index ? matches[index - 1]!.index + matches[index - 1]!.text.length : 0,
        match.index,
      );
      const day = toDateKey(match.start.date());
      if (repeats && match.end && /\b(?:until|through)\b/i.test(match.text))
        recurrenceEnd = toDateKey(match.end.date());
      if (repeats && /\b(?:until|through)\s*$/i.test(prefix)) recurrenceEnd = day;
      else if (
        /\b(?:work(?:\s+on)?(?:\s+it)?|plan(?:ned)?(?:\s+for)?|start(?:ing)?)\s*$/i.test(prefix)
      )
        plannedDate = day;
      else if (!dueDate) {
        dueDate = day;
        if (match.start.isCertain("hour"))
          dueTime = `${pad(match.start.get("hour") ?? 0)}:${pad(match.start.get("minute") ?? 0)}`;
      }
    }
    const line = item.replace(/^[-*]\s+/, "");
    const title = (
      (matches.length || /\bevery\b/i.test(line) ? line.split(dateLead, 1)[0]?.trim() : line) ||
      item
    ).slice(0, 300);
    const candidate = ` ${normalize(title)} `;
    const active = courses.filter(
      (course) =>
        !course.archived &&
        [course.name, course.code, ...course.aliases].some((alias) => {
          const term = alias ? normalize(alias) : "";
          return term.length >= 2 && candidate.includes(` ${term} `);
        }),
    );
    const tagged = item.match(/\b(?:every|each)\s+(day|week|month)\b/i)?.[1]?.toLowerCase();
    const recurrence =
      tagged === "day"
        ? "daily"
        : tagged === "week"
          ? "weekly"
          : tagged === "month"
            ? "monthly"
            : "none";
    const taskType = /\b(?:study|review|practice)\b/i.test(title)
      ? "study"
      : /\bquiz\b/i.test(title)
        ? "quiz"
        : /\b(?:test|exam)\b/i.test(title)
          ? "exam"
          : /\b(?:essay|paper)\b/i.test(title)
            ? "essay"
            : /\blab\b/i.test(title)
              ? "lab"
              : /\bread\b/i.test(title)
                ? "reading"
                : "assignment";
    const warning =
      active.length > 1
        ? "Multiple courses match. Choose a course."
        : recurrence !== "none" && !plannedDate
          ? "Choose the first work date for this repeating task."
          : /\b(?:every|each)\b/i.test(item) && recurrence === "none"
            ? "Open the task editor to set a custom repeat schedule."
            : !dueDate && !plannedDate
              ? "No date found. Add one if needed."
              : "";
    return {
      title,
      courseId: active.length === 1 ? active[0]!.id : "",
      dueDate,
      dueTime,
      plannedDate,
      recurrenceEnd,
      taskType,
      priority: /\b(?:urgent|asap|high priority)\b/i.test(item) ? "high" : "medium",
      recurrence,
      warning,
    };
  });
}
