import { PaceSelect } from "@/components/ui/pace-select";
import { type FormEvent, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CanvasRequestError,
  importCanvasCourse,
  requestCanvas,
  useCourses,
  useProfile,
} from "@/lib/db";
import type {
  CanvasAssignment,
  CanvasCourse,
} from "../../supabase/functions/canvas-preview/canvas";
import type { CanvasConnection } from "../../supabase/functions/canvas-preview/snapshot";
import { Button } from "@/components/ui/button";
import { HelpHint } from "@/components/help-hint";
import { Input } from "@/components/ui/input";

type PreviewBase = { source: string; truncated: boolean };
type CourseList = PreviewBase & { courses: CanvasCourse[] };
type AssignmentList = PreviewBase & { assignments: CanvasAssignment[] };

type ConnectionResponse = { connection: CanvasConnection | null };
const connectionKey = ["canvas-connection"];

export function CanvasImport() {
  const cache = useQueryClient();
  const { data: paceCourses = [] } = useCourses();
  const { data: profile } = useProfile();
  const token = useRef("");
  const busy = useRef(false);
  const [loading, setLoading] = useState<
    "courses" | "assignments" | "saving" | "refresh" | "disconnect" | null
  >(null);
  const [sessionCatalog, setSessionCatalog] = useState<CourseList | null>(null);
  const [autoFetch, setAutoFetch] = useState(true);
  const connectionQuery = useQuery({
    queryKey: connectionKey,
    queryFn: () => requestCanvas<ConnectionResponse>({ action: "status" }),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const functionMissing =
    connectionQuery.error instanceof CanvasRequestError && connectionQuery.error.status === 404;
  const [courseId, setCourseId] = useState("");
  const [existing, setExisting] = useState("");
  const [preview, setPreview] = useState<AssignmentList | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");

  const connection = sessionCatalog ? null : connectionQuery.data?.connection;
  const catalog = sessionCatalog ?? connection?.snapshot;
  const picked = courseId || (catalog?.courses.length === 1 ? catalog.courses[0]!.id : "");
  const course = catalog?.courses.find((entry) => entry.id === picked);
  const ref = catalog && course ? `${catalog.source}:course:${course.id}` : "";
  const linkedCourse = paceCourses.find((entry) => entry.canvas_ref === ref);
  const known = paceCourses.filter((entry) => !entry.canvas_ref && !entry.archived);
  const dateFormat = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(profile?.timezone ? { timeZone: profile.timezone } : {}),
  });

  function clearPreview() {
    setPreview(null);
    setExisting("");
    setSelected(new Set());
    setMessage("");
  }

  async function changeConnection(action: "refresh" | "disconnect") {
    if (busy.current) return;
    busy.current = true;
    setLoading(action);
    setMessage("");
    try {
      if (connection) {
        const updated = await requestCanvas<ConnectionResponse>({ action });
        await cache.cancelQueries({ queryKey: connectionKey });
        cache.setQueryData(connectionKey, updated);
      }
      if (action === "disconnect") {
        token.current = "";
        setSessionCatalog(null);
        setCourseId("");
      }
      clearPreview();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t update the Canvas connection.");
    } finally {
      setLoading(null);
      busy.current = false;
    }
  }

  async function loadCourses(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const value = String(new FormData(form).get("token") ?? "").trim();
    form.reset();
    if (!value) return;
    busy.current = true;
    setLoading("courses");
    setMessage("");
    try {
      if (autoFetch && !connectionQuery.error) {
        const saved = await requestCanvas<ConnectionResponse>({ action: "connect", token: value });
        await cache.cancelQueries({ queryKey: connectionKey });
        cache.setQueryData(connectionKey, saved);
      } else {
        const list = await requestCanvas<CourseList>({ token: value });
        token.current = value;
        setSessionCatalog(list);
      }
      setCourseId("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t load courses.");
    } finally {
      setLoading(null);
      busy.current = false;
    }
  }

  async function loadAssignments() {
    if (!course || !catalog || busy.current) return;
    busy.current = true;
    setLoading("assignments");
    clearPreview();
    try {
      const syncedCourse = connection?.snapshot.courses.find((entry) => entry.id === course.id);
      if (syncedCourse?.assignmentsUnavailable)
        throw new Error(
          "Canvas couldn’t provide assignments for this course. Choose another course or refresh the connection.",
        );
      const list = syncedCourse
        ? {
            source: catalog.source,
            truncated: syncedCourse.assignmentsTruncated,
            assignments: syncedCourse.assignments,
          }
        : await requestCanvas<AssignmentList>({ token: token.current, courseId: course.id });
      if (catalog.source !== list.source)
        throw new Error("The school’s Canvas address changed. Disconnect and reconnect.");
      setPreview(list);
      setSelected(new Set(list.assignments.map((assignment) => assignment.id)));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t load assignments.");
    } finally {
      setLoading(null);
      busy.current = false;
    }
  }

  async function importSelection(event: FormEvent) {
    event.preventDefault();
    if (!preview || !course || busy.current) return;
    busy.current = true;
    setLoading("saving");
    setMessage("");
    const assignments = preview.assignments.filter((assignment) => selected.has(assignment.id));
    try {
      const added = await importCanvasCourse({
        p_source: preview.source,
        p_course: course,
        p_assignments: assignments,
        ...(existing && !linkedCourse ? { p_existing_course: existing } : {}),
      });
      const skipped = assignments.length - added;
      toast.success(
        added
          ? `Imported ${added} ${added === 1 ? "assignment" : "assignments"}`
          : "Canvas course saved",
      );
      clearPreview();
      setMessage(
        skipped
          ? `${skipped} already in Pace. Existing tasks kept their dates and status.`
          : "Import saved.",
      );
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["courses"] }),
        cache.invalidateQueries({ queryKey: ["tasks"] }),
      ]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t import this selection.");
    } finally {
      setLoading(null);
      busy.current = false;
    }
  }

  return (
    <section className="page-section max-w-3xl space-y-4 p-4 sm:p-5">
      {catalog ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1 text-sm text-muted-foreground">
              <p>
                {connection
                  ? `Last fetched ${dateFormat.format(new Date(connection.fetchedAt))}`
                  : `Connected to ${catalog.source} for this visit.`}
              </p>
              {connection?.state === "connected" && (
                <p>Automatic refresh about every six hours, even when Pace is closed.</p>
              )}
              {connection?.nextRefreshAt && connection.state !== "reconnect" && (
                <div className="flex items-center gap-1">
                  <p>
                    Next eligible refresh {dateFormat.format(new Date(connection.nextRefreshAt))}
                  </p>
                  <HelpHint label="next eligible Canvas refresh">
                    This is the earliest time Pace can check again. The next hourly check updates
                    your saved preview. Use Refresh now to check sooner.
                  </HelpHint>
                </div>
              )}
              {connection?.state === "retrying" && (
                <p role="status">
                  Canvas couldn’t refresh. Pace will retry. Your last preview is still available.
                </p>
              )}
              {connection?.state === "reconnect" && (
                <p role="status">
                  Disconnect and reconnect with a new Canvas token to resume refresh.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {connection && connection.state !== "reconnect" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void changeConnection("refresh")}
                  disabled={loading !== null}
                >
                  {loading === "refresh" ? "Refreshing…" : "Refresh now"}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void changeConnection("disconnect")}
                disabled={loading !== null}
              >
                Disconnect
              </Button>
            </div>
          </div>
          {catalog.truncated && (
            <p className="text-sm">
              {connection
                ? "Automatic refresh shows up to 12 active courses."
                : "Canvas returned more courses than can fit in this preview."}
            </p>
          )}
          {catalog.courses.length === 0 ? (
            <p className="text-sm">Canvas returned no active student courses for this account.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                Canvas course
                <PaceSelect
                  label="Canvas course"
                  placeholder="Choose a course"
                  value={picked}
                  disabled={loading !== null}
                  options={catalog.courses.map((entry) => ({ value: entry.id, label: entry.name }))}
                  onChange={(value) => {
                    setCourseId(value);
                    clearPreview();
                  }}
                />
              </label>
              <Button onClick={() => void loadAssignments()} disabled={!course || loading !== null}>
                {loading === "assignments" ? "Loading…" : "Preview assignments"}
              </Button>
            </div>
          )}
          {preview && course && (
            <form
              className="space-y-4 border-t border-border pt-4"
              onSubmit={(event) => void importSelection(event)}
            >
              <fieldset className="space-y-3" disabled={loading !== null}>
                {linkedCourse ? (
                  <p className="text-sm">
                    Import into <strong>{linkedCourse.name}</strong>.
                  </p>
                ) : (
                  <label className="grid gap-1 text-sm">
                    Where to save
                    <PaceSelect
                      label="Where to save"
                      value={existing}
                      disabled={loading !== null}
                      options={[
                        { value: "", label: `Create a Pace course for ${course.name}` },
                        ...known.map((entry) => ({
                          value: entry.id,
                          label: `Link to ${entry.name}`,
                        })),
                      ]}
                      onChange={setExisting}
                    />
                  </label>
                )}
                {preview.truncated && (
                  <p className="text-sm">Showing the first 300 assignments Canvas returned.</p>
                )}
                {preview.assignments.length ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">Unsubmitted assignments</h2>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSelected(new Set(preview.assignments.map((entry) => entry.id)))
                          }
                        >
                          Select all
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelected(new Set())}
                        >
                          Deselect all
                        </Button>
                      </div>
                    </div>
                    <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
                      {preview.assignments.map((assignment) => (
                        <li key={assignment.id}>
                          <label className="flex cursor-pointer gap-3 p-3 text-sm">
                            <input
                              className="mt-0.5 self-start accent-primary"
                              type="checkbox"
                              checked={selected.has(assignment.id)}
                              onChange={(event) => {
                                const next = new Set(selected);
                                if (event.target.checked) next.add(assignment.id);
                                else next.delete(assignment.id);
                                setSelected(next);
                              }}
                            />
                            <span className="min-w-0 break-words">
                              {assignment.title}
                              <span className="block text-xs text-muted-foreground">
                                {assignment.dueAt
                                  ? dateFormat.format(new Date(assignment.dueAt))
                                  : "No deadline"}
                              </span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-sm">
                    Canvas returned no unsubmitted assignments for this course.
                  </p>
                )}
                <Button type="submit" disabled={loading !== null}>
                  {loading === "saving"
                    ? "Importing…"
                    : selected.size
                      ? `Import ${selected.size} ${selected.size === 1 ? "assignment" : "assignments"}`
                      : "Save course only"}
                </Button>
              </fieldset>
            </form>
          )}
        </>
      ) : connectionQuery.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Checking Canvas connection…
        </p>
      ) : functionMissing ? (
        <div className="space-y-2" role="status">
          <p className="font-medium">Canvas setup is incomplete</p>
          <p className="text-sm text-muted-foreground">
            Ask a Pace admin to publish the latest Pace build.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={connectionQuery.isFetching}
            onClick={() => void connectionQuery.refetch()}
          >
            Check deployment
          </Button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(event) => void loadCourses(event)}>
          <p className="text-sm text-muted-foreground">
            Use a school-approved Canvas access token. For automatic refresh, Pace stores the token
            encrypted until you disconnect.
          </p>
          {connectionQuery.error && (
            <p role="status" className="text-sm text-muted-foreground">
              Pace couldn’t load your saved connection. You can try a one-time preview while
              automatic refresh is unavailable.
            </p>
          )}
          <div className="flex items-center gap-2 text-sm">
            <input
              id="canvas-auto-fetch"
              type="checkbox"
              className="accent-primary"
              checked={autoFetch && !connectionQuery.error}
              disabled={loading !== null || !!connectionQuery.error}
              onChange={(event) => setAutoFetch(event.target.checked)}
            />
            <label htmlFor="canvas-auto-fetch">Fetch automatically every six hours</label>
            <HelpHint label="automatic Canvas refresh">
              A background job updates the saved preview while Pace is closed. Review assignments
              and confirm an import to turn them into tasks.
            </HelpHint>
          </div>
          <label className="grid gap-1 text-sm">
            Canvas access token
            <Input
              type="password"
              name="token"
              autoComplete="off"
              maxLength={2048}
              required
              disabled={loading !== null}
            />
          </label>
          <Button type="submit" disabled={loading !== null}>
            {loading === "courses"
              ? "Loading…"
              : autoFetch && !connectionQuery.error
                ? "Connect and fetch"
                : "Load courses"}
          </Button>
        </form>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </section>
  );
}
