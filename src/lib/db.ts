import { useMutation, useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { SettingsPatch } from "@/lib/account-settings";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { nextInstanceDates } from "./recurrence";
import { dateKeyInTimeZone, dateTimeInTimeZoneToIso } from "./task-utils";

type T = Database["public"]["Tables"];
export type Profile = T["profiles"]["Row"];
export type Course = T["courses"]["Row"];
export type Project = T["projects"]["Row"];
export type Milestone = T["milestones"]["Row"];
export type Task = T["tasks"]["Row"];
export type Subtask = T["subtasks"]["Row"];
export type FocusSession = T["focus_sessions"]["Row"];
export type TaskInsert = T["tasks"]["Insert"];

const unwrap = <D,>(r: { data: D | null; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data as D;
};

const STALE = 5 * 60_000;

// PostgREST limits a response to 1,000 rows. Each caller adds an id tie-breaker
// so records with the same date or position have a stable order across pages.
export async function readPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>) {
  const rows: T[] = [];
  const size = 1000;
  for (;;) {
    const page = unwrap(await fetchPage(rows.length, rows.length + size - 1));
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  staleTime: STALE,
  queryFn: async () => {
    // Local session read — avoids an auth-server round trip before every profile fetch.
    const { data: s } = await supabase.auth.getSession();
    if (!s.session?.user) return null;
    return unwrap(await supabase.from("profiles").select("*").eq("id", s.session.user.id).maybeSingle()) as Profile | null;
  },
});
export const coursesQuery = queryOptions({
  queryKey: ["courses"],
  staleTime: STALE,
  queryFn: ({ signal }) => readPages((from, to) =>
    supabase.from("courses").select("*").order("name").order("id")
      .range(from, to).abortSignal(signal),
  ),
});
export const projectsQuery = queryOptions({
  queryKey: ["projects"],
  staleTime: STALE,
  queryFn: ({ signal }) => readPages((from, to) =>
    supabase.from("projects").select("*").order("created_at", { ascending: false }).order("id")
      .range(from, to).abortSignal(signal),
  ),
});
export const milestonesQuery = queryOptions({
  queryKey: ["milestones"],
  staleTime: STALE,
  queryFn: ({ signal }) => readPages((from, to) =>
    supabase.from("milestones").select("*").order("position").order("id")
      .range(from, to).abortSignal(signal),
  ),
});
export const tasksQuery = queryOptions({
  queryKey: ["tasks"],
  staleTime: STALE,
  queryFn: ({ signal }) => readPages((from, to) =>
    supabase.from("tasks").select("*").order("due_at", { ascending: true, nullsFirst: false }).order("id")
      .range(from, to).abortSignal(signal),
  ),
});
export function useSubtasks(taskId?: string) {
  return useQuery({
    queryKey: ["subtasks", taskId],
    enabled: !!taskId,
    queryFn: ({ signal }) => readPages((from, to) =>
      supabase.from("subtasks").select("id,title,done,position")
        .eq("task_id", taskId!).order("position").order("id").range(from, to).abortSignal(signal),
    ),
  });
}

export const focusSessionsQuery = queryOptions({
  queryKey: ["focus_sessions"],
  staleTime: STALE,
  queryFn: ({ signal }) => {
    // 90 days covers every Insights period and the 12-week heatmap.
    const since = new Date(Date.now() - 91 * 86_400_000).toISOString();
    return readPages((from, to) =>
      supabase.from("focus_sessions").select("kind,started_at,duration_seconds,course_id,task_id")
        .eq("kind", "focus").gte("started_at", since).order("started_at", { ascending: false })
        .order("id").range(from, to).abortSignal(signal),
    );
  },
});

export const useProfile = () => useQuery(profileQuery);
export const useCourses = () => useQuery(coursesQuery);
export const useProjects = () => useQuery(projectsQuery);
export const useMilestones = () => useQuery(milestonesQuery);
export const useTasks = () => useQuery(tasksQuery);
export const useFocusSessions = () => useQuery(focusSessionsQuery);

/** Fetch only today's focus sessions for Dashboard and Focus; Insights uses the history query. */
export function useTodayFocusSessions(timeZone: string | null | undefined, enabled = true) {
  const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const today = dateKeyInTimeZone(new Date(), zone);
  const [year, month, day] = today.split("-").map(Number) as [number, number, number];
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);

  return useQuery({
    queryKey: ["focus_sessions", "today", zone, today],
    enabled,
    staleTime: STALE,
    queryFn: ({ signal }) => {
      const start = dateTimeInTimeZoneToIso(today, "00:00", zone);
      const end = dateTimeInTimeZoneToIso(tomorrow, "00:00", zone);
      return readPages((from, to) =>
        supabase.from("focus_sessions").select("id,kind,started_at,duration_seconds,completed,task_id")
          .gte("started_at", start).lt("started_at", end)
          .order("started_at", { ascending: false }).order("id").range(from, to).abortSignal(signal),
      );
    },
  });
}

type TableName = "courses" | "projects" | "milestones" | "tasks" | "subtasks" | "profiles" | "focus_sessions";

const keyOf = (table: TableName) => [table === "profiles" ? "profile" : table];

/** Generic upsert/delete mutation for a user-owned table. RLS enforces ownership server-side. */
export function useSave(table: TableName) {
  const qc = useQueryClient();
  const key = keyOf(table);
  return useMutation({
    mutationFn: async (row: Record<string, unknown>) => {
      const { id, ...rest } = row;
      if (id) return unwrap(await supabase.from(table).update(rest as never).eq("id", id as string).select().single());
      return unwrap(await supabase.from(table).insert(rest as never).select().single());
    },
    // Optimistic update for existing rows so edits feel instant; inserts wait for the server id.
    // Profile queries are a single object, while all other table queries are arrays.
    onMutate: async (row) => {
      if (!row["id"]) return undefined;
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData(key);
      qc.setQueryData(key, (old: unknown) => {
        if (table === "profiles") {
          const profile = old as Record<string, unknown> | null | undefined;
          return profile && profile["id"] === row["id"] ? { ...profile, ...row } : profile;
        }
        if (!Array.isArray(old)) return old;
        return old.map((item) =>
          item && typeof item === "object" && (item as Record<string, unknown>)["id"] === row["id"]
            ? { ...(item as Record<string, unknown>), ...row }
            : item,
        );
      });
      return { previous };
    },
    onError: (e: Error, _row, ctx) => {
      if (ctx) qc.setQueryData(key, ctx.previous);
      toast.error(e.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
export function useSaveAccountSettings() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, patch }: { userId: string; patch: SettingsPatch }) => {
      const { data, error } = await supabase.from("profiles").update(patch).eq("id", userId).select("*").single();
      if (!error && data?.id === userId) return data;
      if ((error?.code === "PGRST204" || error?.code === "42703") && "appearance" in patch) {
        throw new Error("Appearance storage is missing. Apply 0016_appearance.sql in Lovable, then try again.");
      }
      throw new Error("Pace couldn’t save these settings. Try again.");
    },
    onSuccess: async (saved) => {
      if (cache.getQueryData(profileQuery.queryKey)?.id !== saved.id) return;
      await cache.cancelQueries({ queryKey: profileQuery.queryKey });
      cache.setQueryData(profileQuery.queryKey, (old) => old?.id === saved.id ? saved : old);
    },
  });
}

export type NotificationSettings = T["notification_settings"]["Row"];
export type NotificationSettingsPatch = Partial<
  Omit<T["notification_settings"]["Insert"], "user_id">
>;

export const notificationSettingsQuery = queryOptions({
  queryKey: ["notification-settings"],
  staleTime: STALE,
  queryFn: async () => {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session?.user) return null;
    return unwrap(
      await supabase
        .from("notification_settings")
        .select("*")
        .eq("user_id", s.session.user.id)
        .maybeSingle(),
    ) as NotificationSettings | null;
  },
});

/** Reminder preferences live in their own table so the cron worker can read them. */
export function useSaveNotificationSettings() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async ({
      userId,
      patch,
    }: {
      userId: string;
      patch: NotificationSettingsPatch;
    }) => {
      const { data, error } = await supabase
        .from("notification_settings")
        .upsert({ user_id: userId, ...patch }, { onConflict: "user_id" })
        .select("*")
        .single();
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205")
          throw new Error(
            "Reminder settings are not set up yet. Apply 0019_background_reminders.sql, then try again.",
          );
        throw new Error(error.message);
      }
      return data as NotificationSettings;
    },
    onSuccess: (saved) => {
      cache.setQueryData(notificationSettingsQuery.queryKey, saved);
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

export async function submitFeedback(args: Database["public"]["Functions"]["pace_submit_feedback"]["Args"]) {
  const result = await supabase.rpc("pace_submit_feedback", args);
  if (result.error?.code === "PGRST202") throw new Error("Feedback is still being set up. Please try again later.");
  if (result.error || result.data !== args.p_submission_id) {
    throw new Error("Pace couldn’t confirm that your feedback was saved. Please try again.");
  }
}

export const savedCapturesQuery = queryOptions({
  queryKey: ["capture_inbox"],
  queryFn: async () => {
    const result = await supabase.from("capture_inbox").select("id,text").order("created_at", { ascending: false }).limit(50);
    if (result.error?.code === "PGRST205" || result.error?.code === "42P01") return null;
    return unwrap(result);
  },
});

export async function saveCapture(text: string) {
  unwrap(await supabase.from("capture_inbox").insert({ text }));
}

export async function discardSavedCapture(id: string) {
  unwrap(await supabase.from("capture_inbox").delete().eq("id", id));
}

export class CanvasRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function requestCanvas<T>(body: { action?: string; token?: string; courseId?: string }) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new CanvasRequestError("Sign in to import from Canvas.", 401);
  const response = await fetch("/api/canvas", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    redirect: "error",
  });
  const payload = await response.json().catch(() => null);
  if (response.ok && payload) return payload as T;
  if (response.status === 404 && (body.action === "status" || typeof payload?.error !== "string")) {
    throw new CanvasRequestError("Canvas needs the latest Pace build published.", 404);
  }
  throw new CanvasRequestError(
    typeof payload?.error === "string" ? payload.error : "Couldn’t load Canvas. Try again.",
    response.status,
  );
}

export async function importCanvasCourse(args: Database["public"]["Functions"]["pace_import_canvas_course"]["Args"]) {
  const result = await supabase.rpc("pace_import_canvas_course", args);
  if (result.error?.code === "PGRST202") throw new Error("Ask your Pace admin to apply the Canvas migration.");
  if (result.error?.code === "23505") throw new Error("This course was just linked. Refresh the preview before trying again.");
  return unwrap(result);
}

export async function saveTaskDrafts(rows: TaskInsert[]) {
  unwrap(await supabase.from("tasks").upsert(rows, { onConflict: "id", ignoreDuplicates: true, defaultToNull: false }));
}

export function useRemove(table: TableName) {
  const qc = useQueryClient();
  const key = keyOf(table);
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from(table).delete().eq("id", id)),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Record<string, unknown>[]>(key);
      qc.setQueryData<Record<string, unknown>[]>(key, (old) => old?.filter((r) => r["id"] !== id));
      return { previous };
    },
    onError: (e: Error, _id, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(e.message);
    },
    onSettled: async () => {
      // Foreign keys set null or cascade when a parent is removed.
      const related: Partial<Record<TableName, TableName[]>> = {
        courses: ["projects", "tasks", "focus_sessions"],
        projects: ["milestones", "tasks"],
        milestones: ["tasks"],
        tasks: ["subtasks", "focus_sessions"],
      };
      await Promise.all([table, ...(related[table] ?? [])].map((name) =>
        qc.invalidateQueries({ queryKey: keyOf(name) }),
      ));
    },
  });
}

/** The series root id for a recurring task (the task itself when it is the root). */
export const seriesIdOf = (t: Task) => t.recurrence_parent_id ?? t.id;

/**
 * Compute the next occurrence of a recurring task. Returns null when the rule
 * has ended. Missed slots are skipped so the next instance lands today or later.
 */
export function nextInstancePatch(t: Task, now = new Date(), timeZone?: string | null): { due_at: string | null; planned_date: string | null } | null {
  return nextInstanceDates(t, now, timeZone);
}

export async function toggleTask(t: Task, timeZone?: string | null) {
  const done = t.status !== "done";
  const patch = done && t.recurrence !== "none" ? nextInstancePatch(t, new Date(), timeZone) : null;
  const atomic = await supabase.rpc("pace_set_task_completion", {
    p_task: t.id, p_done: done, p_has_next: patch !== null, p_next_due: (patch?.due_at ?? null) as string, p_next_planned: (patch?.planned_date ?? null) as string,
  });
  // Older Lovable deployments can still complete tasks until the migration is applied.
  if (atomic.error?.code !== "PGRST202") {
    unwrap(atomic);
    return;
  }
  unwrap(await supabase.from("tasks").update({ status: done ? "done" : "todo", completed_at: done ? new Date().toISOString() : null }).eq("id", t.id));
  if (done && t.recurrence !== "none") {
    if (!patch) return; // series ended
    const sid = seriesIdOf(t);
    // Prevent duplicates: if an open instance of this series already exists, don't spawn another.
    const existing = unwrap(
      await supabase.from("tasks").select("id").eq("recurrence_parent_id", sid).neq("status", "done").neq("id", t.id).limit(1),
    );
    if (existing.length) return;
    const { id: _i, created_at: _c, updated_at: _u, completed_at: _d, canvas_ref: _canvas, ...rest } = t;
    unwrap(await supabase.from("tasks").insert({ ...rest, status: "todo", ...patch, recurrence_parent_id: sid }));
  }
}

/** The board, editor, Quick Add and list all advance recurring work the same way. */
export function useToggleTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: Task) => toggleTask(t, qc.getQueryData(profileQuery.queryKey)?.timezone),
    onMutate: async (t) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<Task[]>(["tasks"])?.find((row) => row.id === t.id);
      const done = t.status !== "done";
      qc.setQueryData<Task[]>(["tasks"], (old) =>
        old?.map((r) => (r.id === t.id ? { ...r, status: done ? "done" : "todo", completed_at: done ? new Date().toISOString() : null } : r)),
      );
      return { previous };
    },
    onError: (e: Error, _t, ctx) => {
      const previous = ctx?.previous;
      if (previous) qc.setQueryData<Task[]>(["tasks"], (rows) =>
        rows?.map((row) => row.id === previous.id ? previous : row),
      );
      toast.error(e.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });
}

/** Skip the current occurrence of a recurring task: advance it to the next slot without completing it. */
export function useSkipOccurrence() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  return useMutation({
    mutationFn: async (t: Task) => {
      const patch = nextInstancePatch(t, new Date(), profile?.timezone);
      if (!patch) throw new Error("This series has ended — no future occurrences.");
      const atomic = await supabase.rpc("pace_skip_task_occurrence", {
        p_task: t.id, p_next_due: patch.due_at as string, p_next_planned: patch.planned_date as string,
      });
      if (atomic.error?.code !== "PGRST202") {
        unwrap(atomic);
        return;
      }
      const sid = seriesIdOf(t);
      const existing = unwrap(
        await supabase.from("tasks").select("id").eq("recurrence_parent_id", sid)
          .eq("planned_date", patch.planned_date ?? "").neq("status", "done").neq("id", t.id).limit(1),
      );
      if (existing.length) throw new Error("That next occurrence already exists. Refresh the task list before skipping.");
      unwrap(await supabase.from("tasks").update(patch).eq("id", t.id));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      toast.success("Skipped to the next occurrence");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export const COURSE_COLORS = ["purple", "blue", "green", "coral", "orange", "pink", "teal", "slate"] as const;
export const colorVar = (c: string | null | undefined) => `var(--course-${COURSE_COLORS.includes(c as never) ? c : "purple"})`;
