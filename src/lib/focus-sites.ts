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

export function sendFocusMessage(message: FocusMessage): Promise<boolean> {
  const runtime = (window as Window & { chrome?: { runtime?: ExtensionRuntime } }).chrome?.runtime;
  if (!runtime?.sendMessage || window.location.origin !== "https://paces.lovable.app")
    return Promise.resolve(false);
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
