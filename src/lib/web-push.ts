import { supabase } from "@/integrations/supabase/client";
import { registerPaceWorker } from "@/lib/browser-notifications";

export function browserSupportsPush() {
  return (
    typeof PushManager !== "undefined" &&
    typeof ServiceWorkerRegistration !== "undefined" &&
    "showNotification" in ServiceWorkerRegistration.prototype
  );
}

export type ReminderWorkerStatus = {
  publicKey: string | null;
  /** Last completed run of the scheduled worker, or null if it has never run. */
  lastRunAt: string | null;
};

export async function reminderWorkerStatus(): Promise<ReminderWorkerStatus> {
  const { data, error } = await supabase.functions.invoke<{
    publicKey?: string;
    lastRunAt?: string | null;
  }>("send-deadline-push", { method: "GET" });
  const publicKey =
    !error && data?.publicKey && /^[A-Za-z0-9_-]{87}$/.test(data.publicKey)
      ? data.publicKey
      : null;
  return {
    publicKey,
    lastRunAt: !error && typeof data?.lastRunAt === "string" ? data.lastRunAt : null,
  };
}

export async function currentPushSubscription() {
  const worker = await registerPaceWorker();
  return worker?.pushManager.getSubscription() ?? null;
}

export async function enableWebPush(key: string) {
  if (!browserSupportsPush())
    throw new Error("This browser cannot receive background notifications.");
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Allow Pace notifications in your browser first.");
  const worker = await registerPaceWorker();
  if (!worker)
    throw new Error(
      "Pace couldn’t start its notification service. Reload the published app and try again.",
    );
  const active = worker.active ? worker : await navigator.serviceWorker.ready;
  const previous = await active.pushManager.getSubscription();
  const bytes = Uint8Array.from(
    atob(
      key
        .replaceAll("-", "+")
        .replaceAll("_", "/")
        .padEnd(Math.ceil(key.length / 4) * 4, "="),
    ),
    (char) => char.charCodeAt(0),
  );
  const subscription =
    previous ??
    (await active.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }));
  const { endpoint, keys } = subscription.toJSON();
  try {
    if (!endpoint || !keys?.["p256dh"] || !keys["auth"])
      throw new Error("Your browser couldn’t create a notification subscription.");
    const { error } = await supabase
      .from("browser_push_subscriptions")
      .upsert(
        { endpoint, p256dh: keys["p256dh"], auth_key: keys["auth"] },
        { onConflict: "user_id,endpoint", ignoreDuplicates: true },
      );
    if (error) throw new Error(error.message);
  } catch (error) {
    if (!previous) await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

export async function disableWebPush() {
  const subscription = browserSupportsPush() ? await currentPushSubscription() : null;
  if (!subscription) return;
  await subscription.unsubscribe();
  // Once the browser unsubscribes its endpoint can no longer receive alerts.
  await supabase.from("browser_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
}
