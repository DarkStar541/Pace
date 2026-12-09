import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { saveTaskDrafts, useCourses, useProfile } from "@/lib/db";
import type { CaptureDraft } from "@/lib/quick-capture";

type ReviewDraft = CaptureDraft & { id: string };

export function useCaptureReview() {
  const courses = useCourses();
  const profile = useProfile();
  const cache = useQueryClient();
  const [drafts, setDrafts] = useState<ReviewDraft[]>([]);
  const [working, setWorking] = useState<"parsing" | "saving" | null>(null);
  const [notice, setNotice] = useState("");
  const gate = useRef(false);
  const timeZone = profile.data?.timezone ?? "UTC";
  const defaults = {
    priority: profile.data?.default_priority ?? "medium",
    estimatedMinutes: profile.data?.default_duration_minutes ?? 60,
  };

  async function prepare(text: string, model = false) {
    if (!text.trim() || gate.current) return;
    gate.current = true;
    setWorking("parsing");
    setNotice("");
    try {
      const { buildCaptureDrafts } = await import("@/lib/quick-capture");
      const active = courses.data ?? [];
      const local = buildCaptureDrafts(text, active, timeZone, new Date(), defaults);
      let result = local;
      if (model) {
        try {
          const { draftOnDevice } = await import("@/lib/on-device-capture");
          result = await draftOnDevice(text, active, timeZone, defaults);
          if (result.length < local.length) throw new Error("Incomplete draft.");
        } catch {
          result = local;
          setNotice(
            "On-device AI couldn’t prepare the batch. Review the browser’s standard drafts below.",
          );
        }
      }
      setDrafts(result.map((draft) => ({ ...draft, id: crypto.randomUUID() })));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t prepare this capture.");
    } finally {
      gate.current = false;
      setWorking(null);
    }
  }

  async function save() {
    if (!drafts.length || gate.current) return false;
    gate.current = true;
    setWorking("saving");
    try {
      const { draftsToTaskRows } = await import("@/lib/quick-capture");
      await saveTaskDrafts(draftsToTaskRows(drafts, timeZone));
      toast.success(
        drafts.length === 1 ? "Task added to Pace" : `${drafts.length} tasks added to Pace`,
      );
      discard();
      await cache.invalidateQueries({ queryKey: ["tasks"] });
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t save this batch.");
      return false;
    } finally {
      gate.current = false;
      setWorking(null);
    }
  }

  function patch(id: string, changes: Partial<CaptureDraft>) {
    setDrafts((items) =>
      items.map((item) => (item.id === id ? { ...item, ...changes, warning: "" } : item)),
    );
  }

  function discard() {
    setDrafts([]);
    setNotice("");
  }

  return {
    courses: courses.data ?? [],
    loadingContext: courses.isLoading || profile.isLoading,
    drafts,
    working,
    notice,
    prepare,
    save,
    patch,
    discard,
    remove: (id: string) => setDrafts((items) => items.filter((item) => item.id !== id)),
  };
}
