import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { discardSavedCapture, saveCapture, savedCapturesQuery } from "@/lib/db";
import { Button } from "@/components/ui/button";

export function SavedCaptures({
  text,
  disabled,
  onLoad,
  onSaved,
}: {
  text: string;
  disabled: boolean;
  onLoad(text: string): void;
  onSaved(text: string): void;
}) {
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();
  const captures = useQuery({ ...savedCapturesQuery, enabled: open, retry: false });
  const refresh = () => cache.invalidateQueries({ queryKey: savedCapturesQuery.queryKey });
  const save = useMutation({
    mutationFn: saveCapture,
    onSuccess: (_result, saved) => {
      onSaved(saved);
      toast.success("Capture saved for later");
      return refresh();
    },
    onError: () => toast.error("Couldn’t save this capture. Your text is still here."),
  });
  const discard = useMutation({
    mutationFn: discardSavedCapture,
    onSuccess: refresh,
    onError: () => toast.error("Couldn’t discard this capture."),
  });

  return (
    <details
      className="border-t border-border pt-2"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
        Saved captures
      </summary>
      <div className="mt-2 space-y-2">
        {captures.isLoading ? (
          <p role="status" className="text-xs text-muted-foreground">
            Loading saved captures…
          </p>
        ) : captures.isError ? (
          <Button type="button" size="sm" variant="outline" onClick={() => void captures.refetch()}>
            Retry saved captures
          </Button>
        ) : captures.data === null ? (
          <p className="text-xs text-muted-foreground">
            Saving captures for later needs database setup.
          </p>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || !text.trim() || save.isPending}
              onClick={() => save.mutate(text.trim())}
            >
              {save.isPending ? "Saving…" : "Save current text for later"}
            </Button>
            {captures.data?.length ? (
              <ul className="divide-y divide-border">
                {captures.data.map((capture) => (
                  <li key={capture.id} className="flex flex-wrap items-center gap-2 py-2">
                    <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm">
                      {capture.text}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={disabled || save.isPending}
                      onClick={() => onLoad(capture.text)}
                    >
                      Load into Quick Add
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={discard.isPending}
                      onClick={() => {
                        if (window.confirm("Discard this saved capture?"))
                          discard.mutate(capture.id);
                      }}
                    >
                      Discard
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No saved captures.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
