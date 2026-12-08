import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCourses, useProfile } from "@/lib/db";
import { inboxQuery, resultData, useStudyMutation } from "@/lib/study-tools";
import type { CaptureDraft } from "@/lib/quick-capture";
import { dateTimeInTimeZoneToIso, PRIORITIES, TASK_TYPES } from "@/lib/task-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QueryState } from "@/components/query-state";

export function CaptureInbox() {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<(CaptureDraft & { id: string })[]>([]);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const gate = useRef(false);
  const { data: courses = [] } = useCourses();
  const { data: profile } = useProfile();
  const inbox = useQuery(inboxQuery);
  const cache = useQueryClient();
  const saveCapture = useStudyMutation(inboxQuery.queryKey, async (value: string) =>
    resultData(await supabase.from("capture_inbox").insert({ text: value })),
  );
  const removeCapture = useStudyMutation(inboxQuery.queryKey, async (id: string) =>
    resultData(await supabase.from("capture_inbox").delete().eq("id", id)),
  );
  const timeZone = profile?.timezone ?? "UTC";

  async function propose(value: string) {
    if (!value.trim()) return;
    setParsing(true);
    try {
      const { buildCaptureDrafts } = await import("@/lib/quick-capture");
      setDrafts(
        buildCaptureDrafts(value.trim(), courses, timeZone).map((draft) => ({
          ...draft,
          id: crypto.randomUUID(),
        })),
      );
    } catch {
      toast.error("Couldn't read this capture. Try one task per line.");
    } finally {
      setParsing(false);
    }
  }
  function patch(id: string, value: Partial<CaptureDraft>) {
    setDrafts((previous) =>
      previous.map((draft) => (draft.id === id ? { ...draft, ...value } : draft)),
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (
      !drafts.length ||
      gate.current ||
      drafts.some(
        (draft) => !draft.title.trim() || (draft.recurrence !== "none" && !draft.plannedDate),
      )
    )
      return;
    if (
      drafts.some(
        (draft) =>
          draft.recurrence !== "none" &&
          ((!draft.dueDate && !draft.recurrenceEnd) ||
            (draft.recurrenceEnd && draft.recurrenceEnd < draft.plannedDate)),
      )
    ) {
      toast.error("Repeating tasks need an end date on or after their first work date.");
      return;
    }
    gate.current = true;
    setSaving(true);
    try {
      resultData(
        await supabase.from("tasks").upsert(
          drafts.map((draft) => ({
            id: draft.id,
            title: draft.title.trim(),
            course_id: draft.courseId || null,
            due_at: draft.dueDate
              ? dateTimeInTimeZoneToIso(draft.dueDate, draft.dueTime || "23:59", timeZone)
              : null,
            planned_date: draft.plannedDate || null,
            task_type: draft.taskType,
            priority: draft.priority,
            recurrence: draft.recurrence,
            recurrence_end: draft.recurrence === "none" ? null : draft.recurrenceEnd || null,
            estimated_minutes: profile?.default_duration_minutes ?? 60,
          })),
          { onConflict: "id", ignoreDuplicates: true },
        ),
      );
      setDrafts([]);
      setText("");
      toast.success(drafts.length === 1 ? "Task added" : `${drafts.length} tasks added`);
      await cache.invalidateQueries({ queryKey: ["tasks"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save these tasks.");
    } finally {
      gate.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="page-section space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Capture inbox</h2>
      <p className="text-sm text-muted-foreground">
        Write one task per line, or separate tasks with semicolons. Drafts are prepared in your
        browser. Review them before adding tasks.
      </p>
      <Textarea
        maxLength={1500}
        rows={4}
        aria-label="Capture text"
        placeholder={
          "Physics lab due Friday, work on it Thursday\nReview calculus every week, start Monday"
        }
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button disabled={!text.trim() || parsing || saving} onClick={() => void propose(text)}>
          Review task drafts
        </Button>
        <Button
          variant="outline"
          disabled={!text.trim() || saveCapture.isPending}
          onClick={() =>
            saveCapture.mutate(text.trim(), {
              onSuccess: () => {
                setText("");
                toast.success("Saved to inbox");
              },
            })
          }
        >
          Save for later
        </Button>
      </div>
      {drafts.length > 0 && (
        <form className="space-y-3" onSubmit={(event) => void save(event)}>
          <fieldset disabled={saving} className="space-y-3">
            {drafts.map((draft, index) => (
              <section
                key={draft.id}
                className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-2"
              >
                <div className="flex gap-2 sm:col-span-2">
                  <Input
                    value={draft.title}
                    aria-label={`Task ${index + 1} title`}
                    required
                    maxLength={300}
                    onChange={(event) => patch(draft.id, { title: event.target.value })}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    type="button"
                    onClick={() =>
                      setDrafts((items) => items.filter((item) => item.id !== draft.id))
                    }
                  >
                    Remove draft
                  </Button>
                </div>
                {draft.warning && (
                  <p className="text-xs text-muted-foreground sm:col-span-2">{draft.warning}</p>
                )}
                <label className="grid gap-1 text-xs">
                  Due date
                  <Input
                    type="date"
                    value={draft.dueDate}
                    onChange={(event) => patch(draft.id, { dueDate: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  Due time
                  <Input
                    type="time"
                    disabled={!draft.dueDate}
                    value={draft.dueTime}
                    onChange={(event) => patch(draft.id, { dueTime: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  Work date
                  <Input
                    type="date"
                    required={draft.recurrence !== "none"}
                    value={draft.plannedDate}
                    onChange={(event) => patch(draft.id, { plannedDate: event.target.value })}
                  />
                </label>
                <Select
                  value={draft.courseId || "__none"}
                  onValueChange={(value) =>
                    patch(draft.id, { courseId: value === "__none" ? "" : value })
                  }
                >
                  <SelectTrigger aria-label="Course">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">No course</SelectItem>
                    {courses
                      .filter((course) => !course.archived)
                      .map((course) => (
                        <SelectItem key={course.id} value={course.id}>
                          {course.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <Select
                  value={draft.recurrence}
                  onValueChange={(value) =>
                    patch(draft.id, { recurrence: value as CaptureDraft["recurrence"] })
                  }
                >
                  <SelectTrigger aria-label="Repeat schedule">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["none", "daily", "weekly", "monthly"].map((value) => (
                      <SelectItem className="capitalize" key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {draft.recurrence !== "none" && (
                  <label className="grid gap-1 text-xs">
                    Repeat until
                    <Input
                      type="date"
                      min={draft.plannedDate}
                      required={!draft.dueDate}
                      value={draft.recurrenceEnd}
                      onChange={(event) => patch(draft.id, { recurrenceEnd: event.target.value })}
                    />
                  </label>
                )}
                <Select
                  value={draft.taskType}
                  onValueChange={(value) => patch(draft.id, { taskType: value })}
                >
                  <SelectTrigger aria-label="Task type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((value) => (
                      <SelectItem className="capitalize" key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={draft.priority}
                  onValueChange={(value) => patch(draft.id, { priority: value })}
                >
                  <SelectTrigger aria-label="Priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((value) => (
                      <SelectItem className="capitalize" key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>
            ))}
          </fieldset>
          <Button type="submit" disabled={saving}>
            Add {drafts.length} {drafts.length === 1 ? "task" : "tasks"}
          </Button>
        </form>
      )}
      {inbox.isLoading ? (
        <QueryState loading loadingLabel="Loading saved captures…" />
      ) : inbox.error ? (
        <QueryState error={inbox.error} onRetry={() => void inbox.refetch()} />
      ) : inbox.data?.length ? (
        <ul className="divide-y divide-border">
          {inbox.data.map((capture) => (
            <li key={capture.id} className="flex flex-wrap items-center gap-2 py-3">
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
                {capture.text}
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={parsing || saving}
                onClick={() => void propose(capture.text)}
              >
                Review
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={removeCapture.isPending}
                onClick={() => {
                  if (window.confirm("Remove this saved capture?"))
                    removeCapture.mutate(capture.id);
                }}
              >
                Discard
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No saved captures.</p>
      )}
    </section>
  );
}
