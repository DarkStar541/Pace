// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { requestCloudDrafts, validToday } from "../../supabase/functions/cloud-quick-add/model";

const task = {
  title: "Lab",
  description: "",
  course: "Physics",
  dueDate: "2026-12-10",
  dueTime: "",
  plannedDate: "",
  estimatedMinutes: null,
  priority: "medium",
  taskType: "lab",
  recurrence: "none",
  recurrenceInterval: 1,
  recurrenceDays: [],
  recurrenceEnd: "",
};
const provider = (tasks: unknown) =>
  Response.json({
    choices: [{ message: { content: JSON.stringify({ tasks }) } }],
  });

describe("Cloud Quick Add", () => {
  it("sends only the capture and reference date to the pinned model", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(provider([task]));
    await expect(
      requestCloudDrafts("fixture-key", "Physics lab due tomorrow", "2026-12-09", request),
    ).resolves.toEqual([task]);
    const [url, options] = request.mock.calls[0]!;
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    expect(options).toMatchObject({ method: "POST", redirect: "error" });
    const body = JSON.parse(String(options?.body));
    expect(body.model).toBe("openai/gpt-6-luna");
    expect(body.store).toBe(false);
    expect(body.tools).toBeUndefined();
    expect(JSON.parse(body.messages[1].content)).toEqual({
      capture: "Physics lab due tomorrow",
      today: "2026-12-09",
    });
  });

  it("rejects unexpected fields, oversized batches, and invalid calendar dates", async () => {
    for (const payload of [[{ ...task, deleteTasks: true }], Array(21).fill(task)]) {
      const request = vi.fn<typeof fetch>().mockResolvedValue(provider(payload));
      await expect(requestCloudDrafts("fixture-key", "Lab", "2026-12-09", request)).rejects.toThrow(
        "Invalid cloud draft",
      );
    }
    expect(validToday("2026-02-30")).toBe(false);
    expect(validToday("2028-02-29")).toBe(true);
  });
});
