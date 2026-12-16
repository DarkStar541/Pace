import { useState } from "react";
import { toast } from "sonner";
import { useTasks, useToggleTask, type Task } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { LazyTaskDialog } from "@/components/lazy-task-dialog";
import { QueryState } from "@/components/query-state";

import type { TaskCommand } from "@/lib/task-utils";

export function QuickTaskActions({
  command,
  onComplete,
}: {
  command: TaskCommand;
  onComplete?: () => void;
}) {
  const tasks = useTasks();
  const toggle = useToggleTask();
  const [editing, setEditing] = useState<Task | null>(null);
  if (tasks.isLoading) return <QueryState loading loadingLabel="Finding tasks…" />;
  if (tasks.error) return <QueryState error={tasks.error} onRetry={() => void tasks.refetch()} />;

  const query = command.title.toLocaleLowerCase();
  const matches = (tasks.data ?? [])
    .filter(
      (task) =>
        task.title.toLocaleLowerCase().includes(query) &&
        (command.action !== "complete" || task.status !== "done"),
    )
    .sort(
      (a, b) =>
        Number(b.title.toLocaleLowerCase() === query) -
        Number(a.title.toLocaleLowerCase() === query),
    );
  if (!matches.length)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        No matching tasks.
      </p>
    );

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <p className="text-sm">
        {command.action === "delete"
          ? "Open the matching task and choose Delete in the editor."
          : command.action === "complete"
            ? "Choose the task to mark complete."
            : "Choose the task to edit."}
      </p>
      <ul className="space-y-1">
        {matches.slice(0, 8).map((task) => (
          <li
            key={task.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2"
          >
            <span className="min-w-0 break-words text-sm">{task.title}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={toggle.isPending}
              aria-label={
                command.action === "complete" ? `Mark ${task.title} complete` : `Open ${task.title}`
              }
              onClick={() => {
                if (command.action !== "complete") setEditing(task);
                else
                  toggle.mutate(task, {
                    onSuccess: () => {
                      toast.success("Task completed");
                      onComplete?.();
                    },
                  });
              }}
            >
              {command.action === "complete" ? "Mark complete" : "Open task"}
            </Button>
          </li>
        ))}
      </ul>
      {matches.length > 8 && (
        <p className="text-xs text-muted-foreground">
          Use a more specific title to see other matches.
        </p>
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
    </div>
  );
}
