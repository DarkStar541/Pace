/* global chrome */
const rules = [1, 2];
const clockAlarm = "pace-focus-end";
const lockedPage = chrome.runtime.getURL("outside.html");
const stateKey = "focusWindow";
const paceOrigin = "https://paces.lovable.app";
const maximumDuration = 181 * 60 * 1000;
let pending = Promise.resolve();

function serial(work) {
  const next = pending.then(work);
  pending = next.catch(() => {});
  return next;
}

function readState() {
  return chrome.storage.session.get(stateKey).then((result) => result[stateKey]);
}

function webUrl(value) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    /* Invalid URL. */
  }
  return null;
}

function isAllowed(url, domains) {
  return domains.some((domain) => url.hostname === domain || url.hostname.endsWith("." + domain));
}

async function release() {
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: rules });
  await chrome.alarms.clear(clockAlarm);
  await chrome.storage.session.remove(stateKey);
}

async function configure(state) {
  const tabs = await chrome.tabs.query({ windowId: state.windowId });
  if (!tabs.length) {
    await release();
    return;
  }
  const condition = { tabIds: tabs.map((tab) => tab.id), resourceTypes: ["main_frame"] };
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: rules,
    addRules: [
      { id: rules[0], priority: 1, action: { type: "block" }, condition },
      {
        id: rules[1],
        priority: 2,
        action: { type: "allow" },
        condition: { ...condition, requestDomains: state.domains },
      },
    ],
  });
  for (const tab of tabs) {
    const url = webUrl(tab.url);
    if (url && !isAllowed(url, state.domains)) {
      await chrome.tabs.update(tab.id, { url: lockedPage }).catch(() => {});
    }
  }
}

async function setClock(state, endsAt) {
  await chrome.storage.session.set({ [stateKey]: { ...state, endsAt } });
  if (endsAt === null) {
    await chrome.alarms.clear(clockAlarm);
  } else {
    await chrome.alarms.create(clockAlarm, { when: endsAt });
  }
}

async function getActiveState() {
  const state = await readState();
  if (state && state.endsAt !== null && state.endsAt <= Date.now()) {
    await release();
    return undefined;
  }
  return state;
}

function futureDeadline(value) {
  return Number.isFinite(value) && value > Date.now() && value <= Date.now() + maximumDuration;
}

async function handle(message) {
  if (!message || typeof message !== "object") return { ok: false };
  const state = await getActiveState();
  if (message.type === "status") return { ok: true, active: Boolean(state) };
  const { sessionId, endsAt } = message;
  if (typeof sessionId !== "string" || !/^[a-f\d-]{36}$/.test(sessionId)) return { ok: false };
  if (message.type === "start") {
    if (state?.sessionId === sessionId) {
      await chrome.windows.update(state.windowId, { focused: true });
      return { ok: true };
    }
    if (!futureDeadline(endsAt) && endsAt !== null) return { ok: false };
    if (!Array.isArray(message.sites) || !message.sites.length || message.sites.length > 8)
      return { ok: false };
    if (message.sites.some((url) => typeof url !== "string" || url.length > 2048))
      return { ok: false };
    const sites = message.sites.map(webUrl);
    if (sites.some((url) => !url)) return { ok: false };
    if (state) await release();
    const focusWindow = await chrome.windows.create({ type: "normal", url: "about:blank" });
    try {
      const tabs = await chrome.tabs.query({ windowId: focusWindow.id });
      for (let index = 1; index < sites.length; index++) {
        tabs.push(
          await chrome.tabs.create({ windowId: focusWindow.id, url: "about:blank", active: false }),
        );
      }
      const next = {
        sessionId,
        windowId: focusWindow.id,
        domains: [...new Set(sites.map((url) => url.hostname))],
      };
      await setClock(next, endsAt);
      await configure(next);
      for (const [index, tab] of tabs.entries()) {
        await chrome.tabs.update(tab.id, { url: sites[index].href });
      }
      return { ok: true };
    } catch (error) {
      await release();
      await chrome.windows.remove(focusWindow.id).catch(() => {});
      throw error;
    }
  }
  if (state?.sessionId !== sessionId) return { ok: false };
  if (message.type === "clock" && (endsAt === null || futureDeadline(endsAt))) {
    await setClock(state, endsAt);
    return { ok: true };
  }
  if (message.type === "stop") {
    await release();
    return { ok: true };
  }
  return { ok: false };
}

chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  const url = webUrl(sender.url);
  if (
    url?.origin !== paceOrigin ||
    url.pathname.replace(/\/$/, "") !== "/focus" ||
    sender.frameId !== 0
  )
    return false;
  serial(() => handle(message)).then(respond, () => respond({ ok: false }));
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL("popup.html")) return false;
  const work = message?.type === "release" ? release : () => handle(message);
  serial(work).then(
    (result) => respond(result ?? { ok: true }),
    () => respond({ ok: false }),
  );
  return true;
});

function updateWindow(windowId) {
  void serial(async () => {
    const state = await getActiveState();
    if (state?.windowId === windowId) await configure(state);
  }).catch(() => {});
}

chrome.tabs.onCreated.addListener((tab) => updateWindow(tab.windowId));
chrome.tabs.onAttached.addListener((_tab, info) => updateWindow(info.newWindowId));
chrome.tabs.onDetached.addListener((_tab, info) => updateWindow(info.oldWindowId));
chrome.tabs.onRemoved.addListener((_tab, info) => {
  if (!info.isWindowClosing) updateWindow(info.windowId);
});
chrome.tabs.onUpdated.addListener((tabId, changes, tab) => {
  if (!changes.url) return;
  void serial(async () => {
    const state = await getActiveState();
    if (state?.windowId !== tab.windowId) return;
    const url = webUrl(changes.url);
    if (url && !isAllowed(url, state.domains)) await chrome.tabs.update(tabId, { url: lockedPage });
  }).catch(() => {});
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === clockAlarm) void serial(getActiveState).catch(() => {});
});
chrome.windows.onRemoved.addListener((windowId) => {
  void serial(async () => {
    const state = await readState();
    if (state?.windowId === windowId) await release();
  }).catch(() => {});
});
