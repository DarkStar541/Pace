import { useMemo, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { useProfile, useTasks, useSave, type Task } from "@/lib/db";
import { projectRecurringOccurrences } from "@/lib/recurrence";
import { dateKeyInTimeZone, weeklyWorkload } from "@/lib/task-utils";
import { LazyTaskDialog } from "@/components/lazy-task-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QueryState } from "@/components/query-state";

const order: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export function StudyPlan() {
  const tasksQuery = useTasks();
  const { data: profile } = useProfile();
  const save = useSave("tasks");
  const [budget, setBudget] = useState("90");
  const [command, setCommand] = useState("");
  const [requested, setRequested] = useState<{ action: "edit" | "delete"; title: string }>();
  const [editing, setEditing] = useState<Task | null>(null);
  const tasks = tasksQuery.data;
  const timeZone = profile?.timezone ?? "UTC";
  const today = dateKeyInTimeZone(new Date(), timeZone);
  const fallback = profile?.default_duration_minutes ?? 60;
  const suggestions = useMemo(() => {
    const open = (tasks ?? []).filter((task) => task.status !== "done");
    const alreadyPlanned = open
      .filter((task) => task.planned_date === today)
      .reduce((sum, task) => sum + (task.estimated_minutes ?? fallback), 0);
    let remaining = Math.max(0, (Number(budget) || 0) - alreadyPlanned);
    const ranked = open
      .filter((task) => !task.planned_date)
      .sort((a, b) => {
        const dateOrder =
          (a.due_at ? Date.parse(a.due_at) : Infinity) -
          (b.due_at ? Date.parse(b.due_at) : Infinity);
        return dateOrder || (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
      });
    return ranked
      .filter((task) => {
        const duration = task.estimated_minutes ?? fallback;
        if (duration > remaining) return false;
        remaining -= duration;
        return true;
      })
      .slice(0, 5);
  }, [tasks, today, budget, fallback]);
  const workload = useMemo(() => {
    const now = new Date();
    const days = weeklyWorkload(
      tasks ?? [],
      now,
      profile?.week_starts_on === 0 ? 0 : 1,
      fallback,
      timeZone,
    );
    const indexed = new Map(days.map((day) => [day.key, { ...day, projected: 0 }]));
    const start = days[0]?.day ?? now;
    const end = days.at(-1)?.day ?? start;
    for (const occurrence of projectRecurringOccurrences(tasks ?? [], start, end, now, timeZone)) {
      const day = indexed.get(occurrence.planned_date);
      if (day) day.projected += occurrence.task.estimated_minutes ?? fallback;
    }
    return [...indexed.values()];
  }, [tasks, profile?.week_starts_on, fallback, timeZone]);
  const matches = requested
    ? (tasks ?? [])
        .filter((task) => task.title.toLowerCase().includes(requested.title.toLowerCase()))
        .slice(0, 8)
    : [];

  function find(event: FormEvent) {
    event.preventDefault();
    const match = command.trim().match(/^(edit|delete)\s+(.+)$/i);
    if (!match?.[1] || !match[2]) {
      setRequested(undefined);
      return;
    }
    setRequested({
      action: match[1].toLowerCase() as "edit" | "delete",
      title: match[2].trim().replace(/^["']|["']$/g, ""),
    });
  }

  if (tasksQuery.isLoading) return <QueryState loading loadingLabel="Finding work to plan…" />;
  if (tasksQuery.error)
    return <QueryState error={tasksQuery.error} onRetry={() => void tasksQuery.refetch()} />;

  return (
    <section className="page-section space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Study plan</h2>
      <p className="text-sm text-muted-foreground">
        Pace suggests unscheduled tasks based on deadlines and the time you have. Assign a work date
        without moving the deadline.
      </p>
      <label className="flex items-center gap-2 text-sm">
        Minutes available today
        <Input
          className="w-24"
          type="number"
          min={0}
          max={720}
          step={5}
          value={budget}
          onChange={(event) => setBudget(event.target.value)}
        />
      </label>
      {suggestions.length ? (
        <ul className="divide-y divide-border">
          {suggestions.map((task) => (
            <li key={task.id} className="flex min-w-0 items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{task.title}</p>
                <p className="text-xs text-muted-foreground">
                  {task.estimated_minutes ?? fallback} min
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={save.isPending}
                onClick={() => save.mutate({ id: task.id, planned_date: today })}
              >
                Plan today
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No unscheduled tasks fit the time left today.
        </p>
      )}
      <div className="border-t border-border pt-3">
        <h3 className="text-sm font-semibold">This week’s workload forecast</h3>
        <dl className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
          {workload.map((day) => {
            const label = format(day.day, "EEE");
            return (
              <div key={day.key} className="min-w-0 rounded-md bg-muted px-1 py-2">
                <dt>{label}</dt>
                <dd className="mt-1 font-medium tabular-nums">{day.minutes + day.projected}m</dd>
              </div>
            );
          })}
        </dl>
        {workload.some((day) => day.projected > 0) && (
          <p className="mt-2 text-xs text-muted-foreground">
            Includes estimated time for upcoming recurring work.
          </p>
        )}
      </div>
      <form onSubmit={find} className="grid gap-2 border-t border-border pt-3">
        <label className="text-sm font-semibold">
          Find a task to edit or delete
          <Input
            className="mt-2"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder="Example: edit physics lab"
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={!/^(edit|delete)\s+\S/i.test(command.trim())}
          className="justify-self-start"
        >
          Find task
        </Button>
      </form>
      {requested && (
        <div className="space-y-2 text-sm">
          {matches.length ? (
            <>
              <p>
                Choose the task to {requested.action}. You can review it in the editor before making
                changes.
              </p>
              {matches.map((task) => (
                <Button
                  key={task.id}
                  size="sm"
                  variant="outline"
                  className="mr-2 max-w-full"
                  onClick={() => setEditing(task)}
                >
                  <span className="truncate">{task.title}</span>
                </Button>
              ))}
            </>
          ) : (
            <p className="text-muted-foreground">No tasks match that title.</p>
          )}
        </div>
      )}
      {editing && (
        <LazyTaskDialog
          task={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        />
      )}
    </section>
  );
}
