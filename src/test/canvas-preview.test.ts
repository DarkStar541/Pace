import { describe, expect, it, vi } from "vitest";
import {
  boundedJson,
  canvasId,
  canvasOrigin,
  loadCanvasPreview,
} from "../../supabase/functions/canvas-preview/canvas";

const origin = "https://school.instructure.com";
const token = "local-fixture-canvas-token";

describe("Canvas preview", () => {
  it("requires a configured HTTPS origin and keeps wide Canvas IDs intact", () => {
    expect(canvasOrigin(origin)).toBe(origin);
    for (const address of [
      "http://school.instructure.com",
      origin + "/courses",
      "https://u:p@school.instructure.com",
      "https://127.0.0.1",
    ]) {
      expect(() => canvasOrigin(address)).toThrow("configure");
    }
    expect(canvasId("9007199254740993")).toBe("9007199254740993");
    expect(canvasId(Number("9007199254740993"))).toBeNull();
    expect(canvasId("../users")).toBeNull();
  });

  it("sends the token only on read-only requests and follows same-endpoint pagination", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json([{ id: "9007199254740993", name: " Physics ", course_code: "PHY" }], {
          headers: {
            Link: `<${origin}/api/v1/courses?page=2>; rel="next", <${origin}/api/v1/courses?page=2>; rel="last"`,
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json([{ id: "2", name: "History", description: "Canvas private details" }]),
      );
    await expect(loadCanvasPreview(origin, token, null, request)).resolves.toEqual({
      source: "school.instructure.com",
      truncated: false,
      courses: [
        { id: "9007199254740993", name: "Physics", code: "PHY" },
        { id: "2", name: "History", code: null },
      ],
    });
    const [first, init] = request.mock.calls[0]!;
    expect(String(first)).toContain("enrollment_type=student&enrollment_state=active");
    expect(init).toMatchObject({
      redirect: "manual",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json+canvas-string-ids" },
    });
    expect(String(request.mock.calls[1]?.[0])).toBe(origin + "/api/v1/courses?page=2");
  });

  it("rejects Canvas redirects without sending the token to the redirect destination", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: "https://elsewhere.invalid/login" },
      }),
    );
    await expect(loadCanvasPreview(origin, token, null, request)).rejects.toMatchObject({
      status: 502,
      message: "Canvas redirected the request. Check the school’s Canvas address.",
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it.each([
    "https://elsewhere.invalid/api/v1/courses?page=2",
    origin + "/api/v1/accounts",
    "https://x:y@school.instructure.com/api/v1/courses?page=2",
  ])("rejects unsafe pagination %s without forwarding auth", async (url) => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json([], {
        headers: { Link: `<${url}>; rel="next"` },
      }),
    );
    await expect(loadCanvasPreview(origin, token, null, request)).rejects.toMatchObject({
      status: 502,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("retains assignment-specific deadlines and discards Canvas content and unpublished items", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json([
        {
          id: "4",
          name: "Report",
          due_at: "2026-12-09T16:00:00-07:00",
          description: "private text",
        },
        { id: "5", name: "Undated", due_at: null },
        { id: "6", name: "Unpublished", published: false },
      ]),
    );
    await expect(loadCanvasPreview(origin, token, "8", request)).resolves.toMatchObject({
      assignments: [
        { id: "4", title: "Report", dueAt: "2026-12-09T23:00:00.000Z" },
        { id: "5", title: "Undated", dueAt: null },
      ],
    });
    expect(String(request.mock.calls[0]?.[0])).toContain(
      "/courses/8/assignments?per_page=100&bucket=unsubmitted",
    );
  });

  it.each([
    [401, null, /rejected the token for school\.instructure\.com/],
    [403, null, /denied access to the course list/],
    [403, "8", /denied access to assignments in this course/],
  ])("explains Canvas HTTP %i for course %s", async (status, courseId, message) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("private response", { status }));
    await expect(loadCanvasPreview(origin, token, courseId, request)).rejects.toMatchObject({
      status,
      message: expect.stringMatching(message),
    });
  });

  it("bounds streamed responses", async () => {
    await expect(boundedJson(new Response(' "oversized" '), 4)).rejects.toMatchObject({
      status: 413,
    });
  });
});
