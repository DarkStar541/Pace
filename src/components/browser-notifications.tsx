import {
  browserSupportsPush,
  currentPushSubscription,
  disableWebPush,
  enableWebPush,
  pushPublicKey,
} from "@/lib/web-push";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HelpHint } from "@/components/help-hint";
import { useQuery } from "@tanstack/react-query";
import { tasksQuery } from "@/lib/db";
import { dateKeyInTimeZone, uniqueDeadlineTasks } from "@/lib/task-utils";
import {
  notificationStatus,
  notifyFocusOnce,
  notifyPace,
  remindOncePerDay,
  remindersEnabled,
  setRemindersEnabled,
} from "@/lib/browser-notifications";

export function DeadlineNotifications({
  profileId,
  timeZone,
}: {
  profileId: string;
  timeZone: string;
}) {
  const [enabled, setEnabled] = useState(false);
  const { data: tasks } = useQuery({ ...tasksQuery, enabled });
  useEffect(() => {
    const sync = () =>
      setEnabled(remindersEnabled(profileId) && notificationStatus() === "granted");
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("pace-reminders-changed", sync);
    return () => {
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pace-reminders-changed", sync);
    };
  }, [profileId]);

  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      try {
        const raw = localStorage.getItem(`pace-focus-timer:${profileId}`);
        if (!raw) return;
        const timer = JSON.parse(raw) as {
          pausedRemainingMs: number | null;
          startedAt: number;
          endsAt: number;
          kind: string;
        };
        const delay = Date.now() - timer.endsAt;
        if (
          timer.pausedRemainingMs === null &&
          delay >= 0 &&
          delay <= 43_200_000 &&
          Number.isFinite(timer.startedAt)
        ) {
          notifyFocusOnce(profileId, timer.startedAt, timer.kind);
        }
      } catch {
        /* Browser storage is optional. */
      }
    };
    check();
    const timer = window.setInterval(check, 1_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, profileId]);

  useEffect(() => {
    if (!enabled || !tasks) return;
    const check = () => {
      if (!remindersEnabled(profileId)) return;
      const day = dateKeyInTimeZone(new Date(), timeZone);
      const count = uniqueDeadlineTasks(tasks).filter(
        (task) =>
          task.status !== "done" &&
          task.due_at &&
          dateKeyInTimeZone(new Date(task.due_at), timeZone) === day,
      ).length;
      remindOncePerDay(profileId, day, count);
    };
    check();
    const interval = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, profileId, timeZone, tasks]);

  return null;
}

function BackgroundReminders() {
  const [key, setKey] = useState<string | null>();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const supported = browserSupportsPush();
  useEffect(() => {
    let mounted = true;
    if (supported)
      void Promise.all([pushPublicKey(), currentPushSubscription()])
        .then(([value, subscription]) => {
          if (mounted) {
            setKey(value);
            setActive(Boolean(subscription));
          }
        })
        .catch(() => {
          if (mounted) setKey(null);
        });
    return () => {
      mounted = false;
    };
  }, [supported]);

  async function toggle() {
    if (busy || (!active && !key)) return;
    setBusy(true);
    try {
      if (active) await disableWebPush();
      else if (key) await enableWebPush(key);
      setActive(!active);
      toast.success(active ? "Background reminders turned off" : "Background reminders enabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t update background reminders.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <div className="flex items-center gap-1">
        <p className="text-sm font-medium">Reminders when Pace is closed</p>
        <HelpHint label="background reminders">
          Enable them on each device you want reminded. On an iPhone or iPad, open Pace from your
          home screen first.
        </HelpHint>
      </div>
      <p className="text-xs text-muted-foreground">
        Send one generic deadline reminder per day to this device. Signing out turns off background
        reminders here.
      </p>
      {key === null && !active ? (
        <p className="text-xs text-muted-foreground">
          Background delivery is awaiting setup for this deployment.
        </p>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || (!key && !active)}
          onClick={() => void toggle()}
        >
          {active ? "Turn off background reminders" : "Enable background reminders"}
        </Button>
      )}
    </div>
  );
}

export function BrowserNotificationSettings({ profileId }: { profileId: string }) {
  const [permission, setPermission] =
    useState<ReturnType<typeof notificationStatus>>("unsupported");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setPermission(notificationStatus());
      setEnabled(remindersEnabled(profileId));
    };
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, [profileId]);

  async function toggle() {
    try {
      const next = enabled ? false : (await Notification.requestPermission()) === "granted";
      setPermission(notificationStatus());
      if (!setRemindersEnabled(profileId, next)) {
        toast.error("This browser could not save the setting.");
        return;
      }
      setEnabled(next);
      if (next) toast.success("Browser reminders are on");
    } catch {
      toast.error("This browser could not turn on notifications.");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Get a deadline summary and a focus timer alert while Pace is open. Alerts omit task titles.
      </p>
      {permission === "unsupported" ? (
        <p className="text-sm">
          Notifications are unavailable in this browser. On iPhone and iPad, open Pace from the home
          screen.
        </p>
      ) : permission === "denied" && !enabled ? (
        <p className="text-sm">
          Allow notifications for Pace in your browser settings, then return here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={enabled ? "outline" : "default"}
            onClick={() => void toggle()}
          >
            {enabled ? "Turn off reminders" : "Enable browser reminders"}
          </Button>
          {enabled && permission === "granted" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                if (
                  !(await notifyPace(
                    "Pace reminders",
                    "Browser reminders are enabled on this device.",
                    "pace-test",
                    "/calendar",
                  ))
                ) {
                  toast.error("This browser couldn't display the notification.");
                }
              }}
            >
              Send test notification
            </Button>
          )}
        </div>
      )}
      <BackgroundReminders />
    </div>
  );
}
