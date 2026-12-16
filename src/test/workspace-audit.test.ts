import { describe, expect, it, vi } from "vitest";
import { readPages } from "@/lib/db";
import { subtaskChanges } from "@/lib/subtasks";
import { createFocusTimerState, pauseClock, readFocusTimer } from "@/lib/focus-timer";
import { nextOccurrenceDate, projectRecurringOccurrences } from "@/lib/recurrence";
import { clockLabel, dateKeyInTimeZone, upcomingWindow } from "@/lib/task-utils";

describe("workspace records", () => {
  it.each([0, 1, 999, 1000, 1001, 2017])("reads all %i rows without gaps", async (count) => {
    const rows = Array.from({ length: count }, (_, id) => ({ id }));
    const load = vi.fn(async (from: number, to: number) => ({
      data: rows.slice(from, to + 1),
      error: null,
    }));
    expect(await readPages(load)).toEqual(rows);
    expect(load).toHaveBeenCalledTimes(Math.floor(count / 1000) + 1);
  });

  it("does not return partial data when a later page fails", async () => {
    await expect(readPages(async (from) => from
      ? { data: null, error: { message: "Disconnected" } }
      : { data: Array.from({ length: 1000 }, () => 1), error: null },
    )).rejects.toThrow("Disconnected");
  });

  it("writes only changed steps and deletes only steps explicitly removed", () => {
    const a = { id: "a", title: "Plan", done: true, position: 0 };
    const b = { id: "b", title: "Draft", done: false, position: 1 };
    const c = { id: "c", title: "Review", done: false, position: 2 };
    expect(subtaskChanges([a, b], [a, b])).toEqual({ changed: [], removed: [] });
    expect(subtaskChanges([a, b, c], [a, { ...c, done: true }])).toEqual({
      changed: [{ ...c, done: true, position: 1 }],
      removed: ["b"],
    });
    expect(subtaskChanges([], [a, b])).toEqual({ changed: [a, b], removed: [] });
  });
});

describe("calendar boundaries", () => {
  it("uses calendar weeks across the spring clock change", () => {
    const sunday = nextOccurrenceDate(
      { recurrence: "weekly", recurrence_interval: 2, recurrence_days: [0] },
      new Date(2026, 2, 1),
    );
    expect(sunday).toEqual(new Date(2026, 2, 15));
  });

  it("uses the saved calendar day across a 23-hour Sunday", () => {
    const upcoming = upcomingWindow(0, new Date("2026-03-08T07:00:00Z"), "America/Denver");
    const task = { status: "todo", planned_date: null };
    expect(upcoming({ ...task, due_at: "2026-03-09T05:59:59Z" })).toBe(true);
    expect(upcoming({ ...task, due_at: "2026-03-09T06:00:00Z" })).toBe(false);
  });

  it("switches zones without retaining the previous account’s date", () => {
    const date = new Date("2026-01-01T00:00:00Z");
    expect(dateKeyInTimeZone(date, "America/Denver")).toBe("2025-12-31");
    expect(dateKeyInTimeZone(date, "Asia/Tokyo")).toBe("2026-01-01");
    expect(clockLabel(date, "invalid")).toBe(clockLabel(date));
    expect(dateKeyInTimeZone(date, "America/Denver")).toBe("2025-12-31");
  });
});

it("restores paused and running clocks and ignores malformed storage", () => {
  const timer = createFocusTimerState("focus", 25, "a", 1000);
  for (const state of [timer, pauseClock(timer, 2000)]) {
    expect(readFocusTimer(JSON.stringify(state))).toEqual(state);
  }
  expect(readFocusTimer("{")).toBeNull();
  expect(readFocusTimer(JSON.stringify({ ...timer, sites: [null] }))).toBeNull();
  expect(readFocusTimer(JSON.stringify({ ...timer, plannedSeconds: 0 }))).toBeNull();
});

it("projects fixed intervals beyond the old 400-slot cutoff", () => {
  const results = projectRecurringOccurrences([{
    id: "task", status: "todo", due_at: null, planned_date: "2026-01-01", recurrence: "daily",
  }], new Date(2030, 0, 1), new Date(2030, 0, 3), new Date(2026, 0, 1));
  expect(results.map((item) => item.planned_date)).toEqual(["2030-01-01", "2030-01-02", "2030-01-03"]);
});
