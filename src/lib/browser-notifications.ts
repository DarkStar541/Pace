const PREFERENCE = "pace.browser-reminders";
let registration: Promise<ServiceWorkerRegistration | undefined> | undefined;

export function registerPaceWorker() {
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !import.meta.env.PROD
  ) {
    return Promise.resolve(undefined);
  }
  return (registration ??= navigator.serviceWorker.register("/pace-sw.js").catch(() => {
    registration = undefined;
    return undefined;
  }));
}

export function notificationStatus(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export function remindersEnabled(profileId: string): boolean {
  try {
    return localStorage.getItem(`${PREFERENCE}.${profileId}`) === "enabled";
  } catch {
    return false;
  }
}

export function setRemindersEnabled(profileId: string, enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(`${PREFERENCE}.${profileId}`, "enabled");
    else localStorage.removeItem(`${PREFERENCE}.${profileId}`);
    window.dispatchEvent(new Event("pace-reminders-changed"));
  } catch {
    return false;
  }
  return true;
}

export async function notifyPace(
  title: string,
  body: string,
  tag: string,
  path: "/focus" | "/calendar",
) {
  if (notificationStatus() !== "granted") return false;
  try {
    const worker = await registerPaceWorker();
    if (worker?.active) {
      await worker.showNotification(title, { body, tag, icon: "/pace-192.png", data: { path } });
    } else {
      const notification = new Notification(title, { body, tag, icon: "/pace-192.png" });
      notification.onclick = () => {
        window.focus();
        window.location.assign(path);
        notification.close();
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function remindOncePerDay(profileId: string, date: string, count: number) {
  if (!count || !remindersEnabled(profileId) || notificationStatus() !== "granted") return;
  const key = `${PREFERENCE}.sent.${profileId}`;
  const send = async () => {
    try {
      if (localStorage.getItem(key) === date) return;
      if (
        await notifyPace(
          "Pace deadline reminder",
          count === 1 ? "One task is due today." : `${count} tasks are due today.`,
          "pace-deadlines",
          "/calendar",
        )
      ) {
        localStorage.setItem(key, date);
      }
    } catch {
      /* Browser storage is optional. */
    }
  };
  if (navigator.locks) void navigator.locks.request(key, send);
  else void send();
}

export function notifyFocusOnce(profileId: string, startedAt: number, kind: string) {
  if (!remindersEnabled(profileId) || notificationStatus() !== "granted") return;
  const key = `${PREFERENCE}.focus.${profileId}`;
  const send = async () => {
    try {
      if (localStorage.getItem(key) === String(startedAt)) return;
      if (
        await notifyPace(
          kind === "focus" ? "Focus session complete" : "Break complete",
          "Your Pace timer has finished.",
          "pace-focus",
          "/focus",
        )
      )
        localStorage.setItem(key, String(startedAt));
    } catch {
      /* Browser storage is optional. */
    }
  };
  if (navigator.locks) void navigator.locks.request(key, send);
  else void send();
}
