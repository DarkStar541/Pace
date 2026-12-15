export const maxFocusSites = 8;
const extensionId = "igbimfgdcbggdahfcgeljiehobbajklo";

export function normalizeFocusSite(input: string): string | null {
  const value = input.trim();
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname.includes(".") ||
      url.username ||
      url.password ||
      /\s/.test(value)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

type FocusMessage =
  | { type: "status" }
  | { type: "start"; sessionId: string; endsAt: number | null; sites: string[] }
  | { type: "clock"; sessionId: string; endsAt: number | null }
  | { type: "stop"; sessionId: string };

type ExtensionRuntime = {
  lastError?: { message?: string };
  sendMessage(
    id: string,
    message: FocusMessage,
    callback: (reply?: { ok?: boolean }) => void,
  ): void;
};

async function sendChromiumFocusMessage(message: FocusMessage): Promise<boolean> {
  const runtime = (window as Window & { chrome?: { runtime?: ExtensionRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return false;
  return new Promise((resolve) => {
    try {
      runtime.sendMessage(extensionId, message, (reply) =>
        resolve(!runtime.lastError && reply?.ok === true),
      );
    } catch {
      resolve(false);
    }
  });
}

export async function sendFocusMessage(message: FocusMessage): Promise<boolean> {
  const origin = window.location.origin;
  if (origin !== "https://paces.lovable.app") return false;
  if (await sendChromiumFocusMessage(message)) return true;
  if (navigator.vendor !== "Apple Computer, Inc.") return false;

  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    function finish(ok: boolean) {
      window.clearTimeout(timeout);
      window.removeEventListener("message", receive);
      resolve(ok);
    }
    function receive(event: MessageEvent) {
      if (
        event.source === window &&
        event.origin === origin &&
        event.data?.type === "pace-focus-response" &&
        event.data.id === id
      )
        finish(event.data.ok === true);
    }
    const timeout = window.setTimeout(() => finish(false), 2500);
    window.addEventListener("message", receive);
    window.postMessage({ type: "pace-focus-request", id, message }, origin);
  });
}

export function openStudyLauncher(sites: string[]): Window | null {
  const popup = window.open("", "_blank", "popup,width=960,height=680");
  if (!popup) return null;
  try {
    popup.sessionStorage.setItem("pace-study-window", JSON.stringify(sites));
    popup.opener = null;
    popup.location.replace("/study-window.html");
    return popup;
  } catch {
    popup.close();
    return null;
  }
}
