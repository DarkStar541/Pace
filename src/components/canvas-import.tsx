import { type FormEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { importCanvasCourse, useCourses, useProfile } from "@/lib/db";
import type {
  CanvasAssignment,
  CanvasCourse,
} from "../../supabase/functions/canvas-preview/canvas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PreviewBase = { source: string; truncated: boolean };
type CourseList = PreviewBase & { courses: CanvasCourse[] };
type AssignmentList = PreviewBase & { assignments: CanvasAssignment[] };

async function requestCanvas<T>(token: string, courseId?: string) {
  const { data, error } = await supabase.functions.invoke<T>("canvas-preview", {
    body: { token, courseId },
  });
  if (!error && data) return data;
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null);
    if (typeof body?.error === "string") throw new Error(body.error);
    if ((error.context as Response).status === 404) {
      throw new Error("Ask your Pace admin to deploy the Canvas preview function.");
    }
  }
  throw new Error("Couldn’t load Canvas. Try again.");
}

export function CanvasImport() {
  const cache = useQueryClient();
  const { data: paceCourses = [] } = useCourses();
  const { data: profile } = useProfile();
  const token = useRef("");
  const busy = useRef(false);
  const [loading, setLoading] = useState<"courses" | "assignments" | "saving" | null>(null);
  const [catalog, setCatalog] = useState<CourseList | null>(null);
  const [courseId, setCourseId] = useState("");
  const [existing, setExisting] = useState("");
  const [preview, setPreview] = useState<AssignmentList | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");

  const course = catalog?.courses.find((entry) => entry.id === courseId);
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

  function disconnect() {
    token.current = "";
    setCatalog(null);
    setCourseId("");
    clearPreview();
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
      const list = await requestCanvas<CourseList>(value);
      token.current = value;
      setCatalog(list);
      setCourseId(list.courses.length === 1 ? list.courses[0]!.id : "");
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
      const list = await requestCanvas<AssignmentList>(token.current, course.id);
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
            <p className="text-sm text-muted-foreground">
              Connected to {catalog.source} for this visit.
            </p>
            <Button variant="outline" size="sm" onClick={disconnect} disabled={loading !== null}>
              Disconnect
            </Button>
          </div>
          {catalog.truncated && (
            <p className="text-sm">Canvas returned more courses than can fit in this preview.</p>
          )}
          {catalog.courses.length === 0 ? (
            <p className="text-sm">Canvas returned no active student courses for this account.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-sm">
                Canvas course
                <select
                  className="h-10 min-w-0 rounded-md border border-input bg-background px-3"
                  value={courseId}
                  disabled={loading !== null}
                  onChange={(event) => {
                    setCourseId(event.target.value);
                    clearPreview();
                  }}
                >
                  <option value="">Choose a course</option>
                  {catalog.courses.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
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
                    <select
                      className="h-10 rounded-md border border-input bg-background px-3"
                      value={existing}
                      onChange={(event) => setExisting(event.target.value)}
                    >
                      <option value="">Create a Pace course for {course.name}</option>
                      {known.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          Link to {entry.name}
                        </option>
                      ))}
                    </select>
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
      ) : (
        <form className="space-y-3" onSubmit={(event) => void loadCourses(event)}>
          <p className="text-sm text-muted-foreground">
            Use a school-approved Canvas access token. Pace keeps it in this page’s memory until you
            disconnect or leave.
          </p>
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
            {loading === "courses" ? "Loading…" : "Load courses"}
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
