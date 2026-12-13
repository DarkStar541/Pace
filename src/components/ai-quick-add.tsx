import { useEffect, useRef, useState, type FormEvent } from "react";
import { WandSparkles } from "lucide-react";
import { CaptureReview } from "@/components/capture-review";
import { HelpHint } from "@/components/help-hint";
import { useCaptureReview } from "@/hooks/use-capture-review";
import { SavedCaptures } from "@/components/saved-captures";
import { QuickTaskActions } from "@/components/quick-task-actions";
import type { OnDeviceAvailability } from "@/lib/on-device-capture";
import { readTaskCommand, type TaskCommand } from "@/lib/task-utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type OnDeviceCapture = typeof import("@/lib/on-device-capture");

export function AiQuickAdd() {
  const review = useCaptureReview();
  const [capture, setCapture] = useState("");
  const [availability, setAvailability] = useState<OnDeviceAvailability>("unavailable");
  const [downloading, setDownloading] = useState(false);
  const [modelMessage, setModelMessage] = useState("");
  const onDevice = useRef<OnDeviceCapture | null>(null);
  const download = useRef<AbortController | null>(null);
  const [useModel, setUseModel] = useState(false);
  const [action, setAction] = useState<TaskCommand | null>(null);
  const command = readTaskCommand(capture);

  function loadCapture(text: string) {
    if (
      capture.trim() &&
      capture !== text &&
      !window.confirm("Replace the text currently in Quick Add?")
    )
      return;
    review.discard();
    setAction(null);
    setCapture(text);
  }

  useEffect(() => {
    if (!("LanguageModel" in globalThis)) return;
    let active = true;
    void import("@/lib/on-device-capture")
      .then((api) => {
        onDevice.current = api;
        return api.onDeviceCaptureAvailability();
      })
      .then((ready) => {
        if (active) setAvailability(ready);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      download.current?.abort();
    };
  }, []);

  async function enableOnDevice() {
    if (!onDevice.current || download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setDownloading(true);
    setModelMessage("");
    try {
      await onDevice.current.downloadOnDeviceModel(controller.signal);
      if (!controller.signal.aborted) {
        setAvailability("available");
        setUseModel(true);
      }
    } catch {
      if (!controller.signal.aborted) {
        setModelMessage(
          "Chrome couldn’t download its model. You can keep drafting tasks or try again.",
        );
      }
    } finally {
      download.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  function prepare(event: FormEvent) {
    event.preventDefault();
    if (!capture.trim() || review.working) return;
    setAction(command);
    if (command) review.discard();
    else void review.prepare(capture, useModel ? "on-device" : "cloud");
  }

  return (
    <div className="space-y-3">
      <form onSubmit={prepare} className="space-y-2">
        <Textarea
          value={capture}
          disabled={review.working !== null}
          onChange={(event) => setCapture(event.target.value)}
          maxLength={1500}
          rows={2}
          placeholder={
            "Physics lab due Friday, work on it Thursday\nRead chapter 4 tomorrow for 30 minutes"
          }
          aria-label="Describe the tasks you want to add"
          className="min-h-20 resize-y"
        />
        <p className="text-xs text-muted-foreground">
          Use one task per line. To change a task, try “edit physics lab” or “mark physics lab
          complete”.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            {availability === "available" ? (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={useModel}
                  disabled={review.working !== null}
                  onChange={(event) => setUseModel(event.target.checked)}
                />
                Use on-device AI instead
              </label>
            ) : availability === "downloadable" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={downloading}
                title="Chrome downloads the model to this device"
                onClick={() => void enableOnDevice()}
              >
                {downloading ? "Downloading Chrome’s model…" : "Download on-device AI"}
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Drafted by AI — leave out private information
              </span>
            )}
            <HelpHint label="AI drafting">
              Pace uses cloud AI to turn your text into task drafts. On supported versions of
              Chrome, on-device AI drafts on this device. Review the drafts before saving.
            </HelpHint>
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={
              !capture.trim() || review.working !== null || (!command && review.loadingContext)
            }
          >
            <WandSparkles className="size-4" />
            {review.working === "parsing" ? "Preparing…" : command ? "Find task" : "Review drafts"}
          </Button>
        </div>
      </form>
      {modelMessage && (
        <p role="status" className="text-xs text-muted-foreground">
          {modelMessage}
        </p>
      )}
      {action && (
        <QuickTaskActions
          command={action}
          onComplete={() => {
            setAction(null);
            setCapture("");
          }}
        />
      )}
      <CaptureReview review={review} onSaved={() => setCapture("")} />
      <SavedCaptures
        text={capture}
        disabled={review.working !== null || !!action || review.drafts.length > 0}
        onLoad={loadCapture}
        onSaved={(saved) => setCapture((current) => (current.trim() === saved ? "" : current))}
      />
    </div>
  );
}
