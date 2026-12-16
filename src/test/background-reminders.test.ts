// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DEFAULT_REMINDER_SETTINGS,
  digestReminder,
  dueReminders,
  localClock,
  plannedReminder,
  remindersForUser,
  type ReminderSettings,
  type ReminderTask,
} from "../../supabase/functions/send-deadline-push/reminders";

const IST = "Asia/Kolkata";
const at = (iso: string) => new Date(iso);

const settings = (patch: Partial<ReminderSettings> = {}): ReminderSettings => ({
  ...DEFAULT_REMINDER_SETTINGS,
  ...patch,
});

const task = (patch: Partial<ReminderTask> = {}): ReminderTask => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Problem set 4",
  status: "todo",
  due_at: null,
  planned_date: null,
  ...patch,
});

describe("localClock", () => {
  it("reads the profile-local day and hour, not the server's", () => {
    // 18:30 UTC is already the next day, 00:00, in India.
    expect(localClock(at("2026-12-17T18:30:00Z"), IST)).toEqual({
      dateKey: "2026-12-18",
      hour: 0,
      minute: 0,
    });
    expect(localClock(at("2026-12-17T18:30:00Z"), "UTC")).toEqual({
      dateKey: "2026-12-17",
      hour: 18,
      minute: 30,
    });
  });

  it("falls back to UTC instead of throwing on a stale saved zone", () => {
    expect(localClock(at("2026-12-17T10:00:00Z"), "Mars/Olympus")).toEqual({
      dateKey: "2026-12-17",
      hour: 10,
      minute: 0,
    });
  });
});

describe("due reminders", () => {
  it("nudges a task whose deadline is inside the next 24 hours", () => {
    // 15:00 in India, deadline at 20:00 the same evening.
    const [reminder] = dueReminders(
      [task({ due_at: "2026-12-17T14:30:00Z" })],
      at("2026-12-17T09:30:00Z"),
      IST,
    );
    expect(reminder?.kind).toBe("due");
    expect(reminder?.body).toBe("Problem set 4 is due in 5 hours (8:00 PM).");
    expect(reminder?.dedupeKey).toBe(
      "due:11111111-1111-4111-8111-111111111111:2026-12-17",
    );
  });

  it("stays quiet outside the waking window", () => {
    // 02:00 in India.
    expect(
      dueReminders([task({ due_at: "2026-12-17T06:00:00Z" })], at("2026-12-16T20:30:00Z"), IST),
    ).toEqual([]);
  });

  it("ignores deadlines further out, deadlines already passed and finished tasks", () => {
    const now = at("2026-12-17T09:30:00Z");
    expect(dueReminders([task({ due_at: "2026-12-18T18:00:00Z" })], now, IST)).toEqual([]);
    expect(dueReminders([task({ due_at: "2026-12-17T08:00:00Z" })], now, IST)).toEqual([]);
    expect(
      dueReminders([task({ due_at: "2026-12-17T12:00:00Z", status: "done" })], now, IST),
    ).toEqual([]);
  });

  it("can be switched off", () => {
    expect(
      dueReminders(
        [task({ due_at: "2026-12-17T12:00:00Z" })],
        at("2026-12-17T09:30:00Z"),
        IST,
        settings({ due_enabled: false }),
      ),
    ).toEqual([]);
  });

  it("keys each task once per local day, so a five-minute cron does not repeat it", () => {
    const now = at("2026-12-17T09:30:00Z");
    const first = dueReminders([task({ due_at: "2026-12-17T12:00:00Z" })], now, IST);
    const later = dueReminders(
      [task({ due_at: "2026-12-17T12:00:00Z" })],
      at("2026-12-17T09:35:00Z"),
      IST,
    );
    expect(first[0]?.dedupeKey).toBe(later[0]?.dedupeKey);
  });
});

describe("planned reminder", () => {
  const tasks = [
    task({ id: "a", title: "Lab report", planned_date: "2026-12-17" }),
    task({ id: "b", title: "Read chapter 6", planned_date: "2026-12-17" }),
    task({ id: "c", title: "Tomorrow's essay", planned_date: "2026-12-18" }),
  ];

  it("fires once at the planned hour with what is still open", () => {
    const reminder = plannedReminder(tasks, at("2026-12-17T11:30:00Z"), IST, settings());
    expect(reminder?.dedupeKey).toBe("planned:2026-12-17");
    expect(reminder?.title).toBe("2 tasks planned today");
    expect(reminder?.body).toBe("Still to do: Lab report, Read chapter 6.");
  });

  it("stays silent at any other hour, on an empty day, or when switched off", () => {
    expect(plannedReminder(tasks, at("2026-12-17T09:30:00Z"), IST, settings())).toBeNull();
    expect(
      plannedReminder([task({ planned_date: "2026-12-20" })], at("2026-12-17T11:30:00Z"), IST),
    ).toBeNull();
    expect(
      plannedReminder(
        tasks,
        at("2026-12-17T11:30:00Z"),
        IST,
        settings({ planned_enabled: false }),
      ),
    ).toBeNull();
  });

  it("leaves out tasks already completed", () => {
    const done = tasks.map((item) => ({ ...item, status: "done" }));
    expect(plannedReminder(done, at("2026-12-17T11:30:00Z"), IST, settings())).toBeNull();
  });
});

describe("daily digest", () => {
  it("counts today's plan, today's deadlines and overdue work in profile time", () => {
    const reminder = digestReminder(
      [
        task({ id: "a", planned_date: "2026-12-17" }),
        task({ id: "b", due_at: "2026-12-17T12:00:00Z" }),
        // 16 Dec 15:30 in India: yesterday, so overdue.
        task({ id: "c", due_at: "2026-12-16T10:00:00Z" }),
      ],
      at("2026-12-17T01:30:00Z"), // 07:00 in India
      IST,
      settings(),
    );
    expect(reminder?.dedupeKey).toBe("digest:2026-12-17");
    expect(reminder?.body).toBe("1 planned · 1 due today · 1 overdue.");
  });

  it("sends nothing at another hour, on a clear day, or when switched off", () => {
    const one = [task({ planned_date: "2026-12-17" })];
    expect(digestReminder(one, at("2026-12-17T03:30:00Z"), IST, settings())).toBeNull();
    expect(digestReminder([], at("2026-12-17T01:30:00Z"), IST, settings())).toBeNull();
    expect(
      digestReminder(
        one,
        at("2026-12-17T01:30:00Z"),
        IST,
        settings({ digest_enabled: false }),
      ),
    ).toBeNull();
  });
});

describe("remindersForUser", () => {
  it("collects digest, planned nudge and due nudges for one tick", () => {
    const list = remindersForUser(
      [
        task({ id: "a", title: "Lab report", planned_date: "2026-12-17" }),
        task({ id: "b", title: "Quiz", due_at: "2026-12-17T11:00:00Z" }),
      ],
      at("2026-12-17T09:30:00Z"), // 15:00 in India
      IST,
      settings({ digest_hour: 15, planned_hour: 15 }),
    );
    expect(list.map((item) => item.kind)).toEqual(["digest", "planned", "due"]);
    expect(new Set(list.map((item) => item.dedupeKey)).size).toBe(3);
  });
});
