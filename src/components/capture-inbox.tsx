import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { inboxQuery, resultData, useStudyMutation } from "@/lib/study-tools";
import { CaptureReview } from "@/components/capture-review";
import { useCaptureReview } from "@/hooks/use-capture-review";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { QueryState } from "@/components/query-state";

export function CaptureInbox() {
  const [text, setText] = useState("");
  const review = useCaptureReview();
  const inbox = useQuery(inboxQuery);
  const saveCapture = useStudyMutation(inboxQuery.queryKey, async (value: string) =>
    resultData(await supabase.from("capture_inbox").insert({ text: value })),
  );
  const removeCapture = useStudyMutation(inboxQuery.queryKey, async (id: string) =>
    resultData(await supabase.from("capture_inbox").delete().eq("id", id)),
  );

  return (
    <section className="page-section space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Capture inbox</h2>
      <p className="text-sm text-muted-foreground">
        Save a note for later or write one task per line to review a batch.
      </p>
      <Textarea
        maxLength={1500}
        rows={4}
        aria-label="Capture text"
        placeholder={
          "Physics lab due Friday, work on it Thursday\nReview calculus every week, start Monday"
        }
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!text.trim() || review.working !== null || review.loadingContext}
          onClick={() => void review.prepare(text)}
        >
          Review task drafts
        </Button>
        <Button
          variant="outline"
          disabled={!text.trim() || saveCapture.isPending}
          onClick={() =>
            saveCapture.mutate(text.trim(), {
              onSuccess: () => {
                setText("");
                toast.success("Saved to inbox");
              },
            })
          }
        >
          Save for later
        </Button>
      </div>
      <CaptureReview review={review} onSaved={() => setText("")} />
      {inbox.isLoading ? (
        <QueryState loading loadingLabel="Loading saved captures…" />
      ) : inbox.error ? (
        <QueryState error={inbox.error} onRetry={() => void inbox.refetch()} />
      ) : inbox.data?.length ? (
        <ul className="divide-y divide-border">
          {inbox.data.map((capture) => (
            <li key={capture.id} className="flex flex-wrap items-center gap-2 py-3">
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
                {capture.text}
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={review.working !== null || review.loadingContext}
                onClick={() => void review.prepare(capture.text)}
              >
                Review
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={removeCapture.isPending}
                onClick={() => {
                  if (window.confirm("Remove this saved capture?"))
                    removeCapture.mutate(capture.id);
                }}
              >
                Discard
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No saved captures.</p>
      )}
    </section>
  );
}
