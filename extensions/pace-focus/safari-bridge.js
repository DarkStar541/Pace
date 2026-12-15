/* global browser */
const paceOrigin = "https://paces.lovable.app";

window.addEventListener("message", (event) => {
  if (
    event.source !== window ||
    event.origin !== paceOrigin ||
    location.pathname.replace(/\/$/, "") !== "/focus" ||
    event.data?.type !== "pace-focus-request" ||
    typeof event.data.id !== "string"
  )
    return;
  const { id, message } = event.data;
  const reply = (ok) => window.postMessage({ type: "pace-focus-response", id, ok }, paceOrigin);
  browser.runtime.sendMessage({ type: "pace-safari-focus", payload: message }).then(
    (result) => reply(result?.ok === true),
    () => reply(false),
  );
});
