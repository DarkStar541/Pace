import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { WandSparkles } from "lucide-react";
import { CaptureReview } from "@/components/capture-review";
import { useCaptureReview } from "@/hooks/use-capture-review";
import { QuickTaskActions } from "@/components/quick-task-actions";
import type { OnDeviceAvailability } from "@/lib/on-device-capture";
import { cloudQuickAddQuery } from "@/lib/db";
import { readTaskCommand, type TaskCommand } from "@/lib/task-utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type OnDeviceCapture = typeof import("@/lib/on-device-capture");

export function AiQuickAdd() {
  const review = useCaptureReview();
  const cloud = useQuery(cloudQuickAddQuery);
  const [capture, setCapture] = useState("");
  const [availability, setAvailability] = useState<OnDeviceAvailability>("unavailable");
  const [downloading, setDownloading] = useState(false);
  const [modelMessage, setModelMessage] = useState("");
  const onDevice = useRef<OnDeviceCapture | null>(null);
  const download = useRef<AbortController | null>(null);
  const [useModel, setUseModel] = useState(false);
  const [action, setAction] = useState<TaskCommand | null>(null);
  const command = readTaskCommand(capture);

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
    else void review.prepare(capture, useModel ? "on-device" : "browser");
  }

  function prepareInCloud() {
    if (command || !capture.trim() || review.working) return;
    setAction(null);
    void review.prepare(capture, "cloud");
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
          {availability === "available" ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                className="accent-primary"
                checked={useModel}
                disabled={review.working !== null}
                onChange={(event) => setUseModel(event.target.checked)}
              />
              Use on-device AI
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
            <span className="text-xs text-muted-foreground">Drafted on this device</span>
          )}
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
        {cloud.data && !command && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={prepareInCloud}
              disabled={!capture.trim() || review.working !== null || review.loadingContext}
            >
              Review with cloud AI
            </Button>
            <p className="text-xs text-muted-foreground">
              Sends this text to Lovable’s AI gateway. Leave out private information.
            </p>
          </div>
        )}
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
    </div>
  );
}
