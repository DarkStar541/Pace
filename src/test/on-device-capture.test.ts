import { describe, expect, it } from "vitest";
import { readTaskCommand } from "@/lib/task-utils";
import { validateOnDeviceDrafts } from "@/lib/on-device-capture";

const courses = [{ id: "calculus", name: "Calculus", code: "MATH", aliases: [], archived: false }];
const row = {
  title: "Read chapters 2 and 3",
  description: "",
  course: "MATH",
  dueDate: "2026-12-12",
  dueTime: "17:30",
  plannedDate: "2026-12-11",
  estimatedMinutes: 45,
  priority: "medium",
  taskType: "reading",
  recurrence: "none",
  recurrenceInterval: 1,
  recurrenceDays: [],
  recurrenceEnd: "",
};

describe("on-device Quick Add", () => {
  it("maps model course aliases exclusively against the current active courses", () => {
    expect(validateOnDeviceDrafts(JSON.stringify([row]), courses)[0]).toMatchObject({
      courseId: "calculus",
      courseUnresolved: false,
    });
    expect(
      validateOnDeviceDrafts(
        JSON.stringify([{ ...row, course: "Other school course" }]),
        courses,
      )[0],
    ).toMatchObject({ courseId: "", courseUnresolved: true });
  });

  it("rejects impossible dates, unexpected operations, and invalid repeat days", () => {
    for (const invalid of [
      { dueDate: "2026-02-30" },
      { deleteAll: true },
      { recurrenceDays: [7] },
    ]) {
      expect(() =>
        validateOnDeviceDrafts(JSON.stringify([{ ...row, ...invalid }]), courses),
      ).toThrow();
    }
  });

  it("uses explicit commands for existing tasks", () => {
    expect(readTaskCommand("mark Physics lab as complete")).toEqual({
      action: "complete",
      title: "Physics lab",
    });
    expect(readTaskCommand('delete "report"')).toEqual({ action: "delete", title: "report" });
    expect(readTaskCommand("Complete reading due Friday")).toBeNull();
    expect(readTaskCommand("edit report; review math")).toBeNull();
  });
});
