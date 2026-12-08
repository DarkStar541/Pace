import { describe, expect, it } from "vitest";
import type { Course, Task } from "@/lib/db";
import { buildCaptureDrafts } from "@/lib/quick-capture";
import { exportCalendar, importCalendar } from "@/lib/calendar-file";
import { httpLink } from "@/lib/study-tools";

const courses = [
  { id: "physics", name: "Physics", aliases: ["PHY"], code: "PHY110" },
  { id: "calculus", name: "Calculus", aliases: ["Math"], code: "MATH301" },
] as Course[];
const now = new Date("2026-12-07T16:00:00Z");

describe("local capture", () => {
  it("separates tasks, course matches, work dates, and deadlines in the workspace timezone", () => {
    const [lab, calculus] = buildCaptureDrafts(
      "Finish physics lab by Friday, work on it Thursday; review calculus every week, start Monday",
      courses,
      "America/Denver",
      now,
    );
    expect(lab).toMatchObject({
      title: "Finish physics lab",
      courseId: "physics",
      taskType: "lab",
      dueDate: "2026-12-11",
      plannedDate: "2026-12-10",
    });
    expect(calculus).toMatchObject({
      title: "review calculus",
      courseId: "calculus",
      taskType: "study",
      recurrence: "weekly",
      plannedDate: "2026-12-07",
    });
  });

  it("leaves a choice if more than one active course matches", () => {
    expect(
      buildCaptureDrafts("Review math and physics Thursday", courses, "America/Denver", now)[0],
    ).toMatchObject({ courseId: "", warning: "Multiple courses match. Choose a course." });
  });
});

describe("calendar files", () => {
  it("round-trips both dates and escapes multiline and international titles", async () => {
    const tasks = [
      {
        id: "one",
        title: `${"É".repeat(70)}; deadline, with notes\nSecond line`,
        planned_date: "2026-12-10",
        due_at: "2026-12-11T23:00:00Z",
        status: "todo",
      },
    ] as Task[];
    const file = exportCalendar(tasks, now);
    expect(file.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    const result = await importCalendar(file, "America/Denver");
    expect(result.events).toMatchObject([
      { title: `Work: ${tasks[0]!.title}`, day: "2026-12-10", startsAt: null },
      { title: `Due: ${tasks[0]!.title}`, day: "2026-12-11", startsAt: "2026-12-11T23:00:00.000Z" },
    ]);
  });

  it("expands a recurring imported event and respects its exclusions", async () => {
    const source = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:test-week",
      "DTSTAMP:20261201T000000Z",
      "DTSTART;VALUE=DATE:20261201",
      "RRULE:FREQ=WEEKLY;COUNT=3",
      "EXDATE;VALUE=DATE:20261208",
      "SUMMARY:Weekly reading",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const result = await importCalendar(source, "America/Denver", now);
    expect(result.events.map((event) => event.day)).toEqual(["2026-12-01", "2026-12-15"]);
  });

  it("rejects unsafe resource URLs", () => {
    expect(httpLink("javascript:alert(1)")).toBeNull();
    expect(httpLink("https://name:password@example.invalid/notes")).toBeNull();
    expect(httpLink("https://example.invalid/notes")).toBe("https://example.invalid/notes");
  });
});
