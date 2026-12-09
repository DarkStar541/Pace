import type { FormEvent } from "react";
import type { useCaptureReview } from "@/hooks/use-capture-review";
import type { CaptureDraft } from "@/lib/quick-capture";
import { RECURRENCE_OPTIONS } from "@/lib/recurrence";
import { PRIORITIES, TASK_TYPES } from "@/lib/task-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const control = "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm";
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const label = (value: string) => value[0]?.toUpperCase() + value.slice(1);

export function CaptureReview({
  review,
  onSaved,
}: {
  review: ReturnType<typeof useCaptureReview>;
  onSaved(): void;
}) {
  const { courses, drafts, working, notice, patch, discard, remove } = review;
  if (!drafts.length) return null;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (await review.save()) onSaved();
  }

  return (
    <form
      className="space-y-3 rounded-xl border border-border bg-muted/30 p-3"
      onSubmit={(event) => void save(event)}
    >
      <h3 className="text-sm font-semibold">
        {drafts.length === 1 ? "Review your task" : "Review your tasks"}
      </h3>
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <fieldset disabled={working !== null} className="space-y-4">
        {drafts.map((draft, index) => {
          const change = (changes: Partial<CaptureDraft>) => patch(draft.id, changes);
          return (
            <div
              key={draft.id}
              className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
                <label className="grid min-w-0 flex-1 gap-1 text-xs">
                  Task {index + 1} title
                  <Input
                    required
                    maxLength={300}
                    value={draft.title}
                    onChange={(event) => change({ title: event.target.value })}
                  />
                </label>
                <Button variant="ghost" type="button" size="sm" onClick={() => remove(draft.id)}>
                  Remove draft
                </Button>
              </div>
              {(draft.courseUnresolved || draft.warning) && (
                <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
                  {draft.courseUnresolved
                    ? "Choose the correct course or select No course."
                    : draft.warning}
                </p>
              )}
              <label className="grid min-w-0 gap-1 text-xs">
                Course
                <select
                  className={control}
                  aria-label="Course"
                  value={draft.courseUnresolved ? "__choose" : draft.courseId}
                  onChange={(event) =>
                    change({ courseId: event.target.value, courseUnresolved: false })
                  }
                >
                  {draft.courseUnresolved && (
                    <option disabled value="__choose">
                      Choose a course
                    </option>
                  )}
                  <option value="">No course</option>
                  {courses
                    .filter((course) => !course.archived)
                    .map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.code ? `${course.code} · ` : ""}
                        {course.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Task type
                <select
                  className={control}
                  aria-label="Task type"
                  value={draft.taskType}
                  onChange={(event) => change({ taskType: event.target.value })}
                >
                  {TASK_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {label(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Priority
                <select
                  className={control}
                  aria-label="Priority"
                  value={draft.priority}
                  onChange={(event) => change({ priority: event.target.value })}
                >
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {label(value)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Deadline
                <Input
                  type="date"
                  value={draft.dueDate}
                  onChange={(event) => change({ dueDate: event.target.value })}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Deadline time
                <Input
                  type="time"
                  disabled={!draft.dueDate}
                  value={draft.dueTime || (draft.dueDate ? "23:59" : "")}
                  onChange={(event) => change({ dueTime: event.target.value })}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Work date
                <Input
                  type="date"
                  required={draft.recurrence !== "none"}
                  value={draft.plannedDate}
                  onChange={(event) => change({ plannedDate: event.target.value })}
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Estimated minutes
                <Input
                  type="number"
                  min={0}
                  max={10000}
                  value={draft.estimatedMinutes ?? ""}
                  onChange={(event) =>
                    change({
                      estimatedMinutes:
                        event.target.value === "" ? null : event.target.valueAsNumber,
                    })
                  }
                />
              </label>
              <label className="grid min-w-0 gap-1 text-xs">
                Repeat
                <select
                  className={control}
                  aria-label="Repeat"
                  value={draft.recurrence}
                  onChange={(event) =>
                    change({
                      recurrence: event.target.value as CaptureDraft["recurrence"],
                      recurrenceInterval: 1,
                      recurrenceDays: [],
                    })
                  }
                >
                  {RECURRENCE_OPTIONS.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {draft.recurrence !== "none" && (
                <>
                  {draft.recurrence !== "weekdays" && draft.recurrence !== "biweekly" && (
                    <label className="grid min-w-0 gap-1 text-xs">
                      Repeat interval
                      <Input
                        type="number"
                        min={1}
                        max={365}
                        required
                        value={draft.recurrenceInterval || ""}
                        onChange={(event) =>
                          change({ recurrenceInterval: event.target.valueAsNumber })
                        }
                      />
                    </label>
                  )}
                  <label className="grid min-w-0 gap-1 text-xs">
                    Repeat until
                    <Input
                      type="date"
                      min={draft.plannedDate}
                      required={!draft.dueDate}
                      value={draft.recurrenceEnd}
                      onChange={(event) => change({ recurrenceEnd: event.target.value })}
                    />
                  </label>
                  {draft.recurrence === "weekly" && (
                    <div
                      className="flex flex-wrap items-center gap-1 sm:col-span-2 lg:col-span-3"
                      aria-label="Repeat on selected weekdays"
                    >
                      {weekdays.map((day, i) => (
                        <Button
                          type="button"
                          key={day}
                          size="sm"
                          variant={draft.recurrenceDays.includes(i) ? "default" : "outline"}
                          aria-pressed={draft.recurrenceDays.includes(i)}
                          onClick={() =>
                            change({
                              recurrenceDays: draft.recurrenceDays.includes(i)
                                ? draft.recurrenceDays.filter((value) => value !== i)
                                : [...draft.recurrenceDays, i],
                            })
                          }
                        >
                          {day}
                        </Button>
                      ))}
                    </div>
                  )}
                </>
              )}
              <label className="grid min-w-0 gap-1 text-xs sm:col-span-2 lg:col-span-3">
                Description
                <Textarea
                  rows={2}
                  maxLength={1000}
                  value={draft.description}
                  onChange={(event) => change({ description: event.target.value })}
                />
              </label>
            </div>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={discard}
          disabled={working !== null}
        >
          Discard drafts
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={working !== null || drafts.some((draft) => draft.courseUnresolved)}
        >
          {working === "saving"
            ? "Saving…"
            : `Add ${drafts.length} ${drafts.length === 1 ? "task" : "tasks"}`}
        </Button>
      </div>
    </form>
  );
}
