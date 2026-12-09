// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  captureCanvasSnapshot,
  importCanvasKey,
  sealCanvasToken,
  unsealCanvasToken,
} from "../../supabase/functions/canvas-preview/snapshot";

const origin = "https://school.instructure.com";
const token = "fixture-canvas-token-1234";

describe("Canvas automatic refresh", () => {
  it("encrypts with a random nonce and binds the credential to its account and school", async () => {
    const key = await importCanvasKey(Buffer.alloc(32, 49).toString("base64"));
    const wrongKey = await importCanvasKey(Buffer.alloc(32, 50).toString("base64"));
    const sealed = await sealCanvasToken(key, token, "user-a", origin);
    expect(sealed).not.toContain(token);
    expect(sealed).not.toEqual(await sealCanvasToken(key, token, "user-a", origin));
    await expect(unsealCanvasToken(key, sealed, "user-a", origin)).resolves.toBe(token);
    await expect(unsealCanvasToken(key, sealed, "user-b", origin)).rejects.toThrow();
    await expect(
      unsealCanvasToken(key, sealed, "user-a", "https://another.instructure.com"),
    ).rejects.toThrow();
    await expect(unsealCanvasToken(wrongKey, sealed, "user-a", origin)).rejects.toThrow();
  });

  it("refreshes bounded course snapshots and discards Canvas-specific personal content", async () => {
    const request = vi.fn<typeof fetch>(async (raw) => {
      const url = new URL(String(raw));
      expect(url.origin).toBe(origin);
      if (url.pathname === "/api/v1/courses") {
        return Response.json(
          Array.from({ length: 13 }, (_, index) => ({
            id: String(index + 1),
            name: `Course ${index + 1}`,
            description: "Private syllabi",
          })),
        );
      }
      expect(url.searchParams.get("bucket")).toBe("unsubmitted");
      return Response.json([
        {
          id: "154",
          name: "Homework",
          due_at: "2026-12-10T17:00:00Z",
          submission: "Private grades",
        },
      ]);
    });
    const snapshot = await captureCanvasSnapshot(origin, token, request);
    expect(snapshot.truncated).toBe(true);
    expect(snapshot.courses).toHaveLength(12);
    expect(snapshot.courses[0]).toEqual({
      id: "1",
      name: "Course 1",
      code: null,
      assignmentsTruncated: false,
      assignments: [{ id: "154", title: "Homework", dueAt: "2026-12-10T17:00:00.000Z" }],
    });
    expect(request).toHaveBeenCalledTimes(13);
    expect(JSON.stringify(snapshot)).not.toContain("Private");
  });
});
