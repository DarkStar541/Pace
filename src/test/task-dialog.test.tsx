import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { TaskDialog } from "@/components/task-dialog";
import type { Task } from "@/lib/db";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps task edits when subtasks arrive late and leaves untouched steps alone", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const key of ["milestones", "courses", "projects"]) client.setQueryData([key], []);
  client.setQueryData(["profile"], { id: "student", timezone: "America/Denver" });
  const task = {
    id: "task", title: "Essay", status: "todo", task_type: "essay", priority: "medium",
    tags: [], recurrence: "none",
  } as unknown as Task;
  const close = vi.fn();
  let resolve!: (data: unknown) => void;
  const waiting = new Promise((done) => { resolve = done; });
  const steps = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), range: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnValue(waiting),
    delete: vi.fn(), upsert: vi.fn(),
  };
  const tasks = {
    update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: task, error: null }),
  };
  from.mockImplementation((name) => name === "subtasks" ? steps : tasks);
  const view = render(
    <QueryClientProvider client={client}>
      <TaskDialog task={task} open onOpenChange={close} />
    </QueryClientProvider>,
  );
  const save = screen.getByRole("button", { name: "Save" });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: "Task title" }), { target: { value: "Revised essay" } });
  expect(steps.eq).toHaveBeenCalledWith("task_id", task.id);
  resolve({ data: [{ id: "a", title: "Draft", done: true, position: 0 }], error: null });
  expect(await screen.findByDisplayValue("Draft")).toBeInTheDocument();
  expect(screen.getByDisplayValue("Revised essay")).toBeInTheDocument();
  fireEvent.click(save);
  await waitFor(() => expect(close).toHaveBeenCalledWith(false));
  expect(steps.delete).not.toHaveBeenCalled();
  expect(steps.upsert).not.toHaveBeenCalled();
  view.unmount();
  client.clear();
});
