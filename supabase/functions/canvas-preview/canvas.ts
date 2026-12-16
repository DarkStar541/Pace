export type CanvasCourse = { id: string; name: string; code: string | null };
export type CanvasAssignment = { id: string; title: string; dueAt: string | null };

export class CanvasError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function canvasOrigin(value: string): string {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      /^(?=.{1,120}$)(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(url.hostname)
    )
      return url.origin;
  } catch {
    // Invalid configuration is reported without exposing its value.
  }
  throw new CanvasError("Ask your Pace admin to configure the school’s Canvas address.", 503);
}

export function canvasId(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) value = String(value);
  return typeof value === "string" && /^[1-9]\d{0,19}$/.test(value) ? value : null;
}

export async function boundedJson(response: Request | Response, limit: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new CanvasError("The request has no data.", 400);
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => undefined);
        throw new CanvasError("The response was too large to process.", 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

const nextPage = (header: string, page: URL) => {
  const link = header.match(/<([^<>]+)>\s*;\s*rel\s*=\s*"?next"?(?=\s*[,;]|\s*$)/i)?.[1];
  if (!link) return null;
  const next = new URL(link, page);
  if (
    next.origin !== page.origin ||
    next.pathname !== page.pathname ||
    next.username ||
    next.password ||
    next.hash
  ) {
    throw new CanvasError("Canvas returned an unexpected pagination address.", 502);
  }
  return next;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

const tidy = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max).trim() : "";

function parseCourse(row: unknown): CanvasCourse | null {
  const { id, name, course_code } = asRecord(row);
  const key = canvasId(id);
  const title = tidy(name, 120);
  return key && title ? { id: key, name: title, code: tidy(course_code, 120) || null } : null;
}

function parseAssignment(row: unknown): CanvasAssignment | null {
  const { id, name, due_at, published } = asRecord(row);
  const key = canvasId(id);
  const title = tidy(name, 300);
  if (!key || !title || published === false) return null;
  const instant =
    typeof due_at === "string" && /^\d{4}-\d{2}-\d{2}T/.test(due_at) ? Date.parse(due_at) : NaN;
  return {
    id: key,
    title,
    dueAt: Number.isFinite(instant) ? new Date(instant).toISOString() : null,
  };
}

export async function loadCanvasPreview(
  origin: string,
  token: string,
  courseId: string | null,
  request = fetch,
) {
  const signal = AbortSignal.timeout(15_000);
  const pathname = courseId ? `/api/v1/courses/${courseId}/assignments` : "/api/v1/courses";
  const first = new URL(pathname, origin);
  first.searchParams.set("per_page", "100");
  if (courseId) {
    first.searchParams.set("bucket", "unsubmitted");
    first.searchParams.set("order_by", "due_at");
  } else {
    first.searchParams.set("enrollment_type", "student");
    first.searchParams.set("enrollment_state", "active");
  }
  const courses = new Map<string, CanvasCourse>();
  const assignments = new Map<string, CanvasAssignment>();
  const visited = new Set<string>();
  let page: URL | null = first;
  while (page && visited.size < 3) {
    if (visited.has(page.href)) throw new CanvasError("Canvas repeated a pagination link.", 502);
    visited.add(page.href);
    const response = await request(page, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json+canvas-string-ids" },
      // Some Workers builds don't support "error". Handle redirects explicitly so the token
      // stays on the configured Canvas endpoint.
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status >= 300 && response.status < 400)
        throw new CanvasError(
          "Canvas redirected the request. Check the school’s Canvas address.",
          502,
        );
      if (response.status === 401)
        throw new CanvasError(
          `Canvas rejected the token for ${first.hostname}. Paste the full personal access token created on that Canvas site.`,
          401,
        );
      if (response.status === 403)
        throw new CanvasError(
          courseId
            ? "Canvas denied access to assignments in this course."
            : `Canvas denied access to the course list on ${first.hostname}. Ask your school’s Canvas admin whether your account can read courses through the API.`,
          403,
        );
      if (response.status === 404)
        throw new CanvasError("Canvas couldn’t find that course for your account.", 404);
      if (response.status === 429)
        throw new CanvasError("Canvas is limiting requests. Wait a minute and try again.", 429);
      throw new CanvasError("Canvas is temporarily unavailable.", 502);
    }
    const rows = await boundedJson(response, 8 * 1024 * 1024);
    if (!Array.isArray(rows) || rows.length > 100)
      throw new CanvasError("Canvas returned an unexpected response.", 502);
    for (const row of rows) {
      if (courseId) {
        const assignment = parseAssignment(row);
        if (assignment) assignments.set(assignment.id, assignment);
      } else {
        const course = parseCourse(row);
        if (course) courses.set(course.id, course);
      }
    }
    page = nextPage(response.headers.get("link") ?? "", page);
  }
  const shared = { source: new URL(origin).hostname, truncated: page !== null };
  return courseId
    ? { ...shared, assignments: [...assignments.values()] }
    : { ...shared, courses: [...courses.values()] };
}
