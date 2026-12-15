/* global browser, chrome */
const api = typeof browser === "undefined" ? chrome : browser;
const safari = Boolean(api.webNavigation);
const rules = [1, 2];
const clockAlarm = "pace-focus-end";
const lockedPage = api.runtime.getURL("outside.html");
const stateKey = "focusWindow";
const paceOrigin = "https://paces.lovable.app";
const maximumDuration = 181 * 60 * 1000;
const safariSites = ["http://*/*", "https://*/*"];
let pending = Promise.resolve();

function serial(work) {
  const next = pending.then(work);
  pending = next.catch(() => {});
  return next;
}

function readState() {
  return api.storage.session.get(stateKey).then((result) => result[stateKey]);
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
  if (!safari) await api.declarativeNetRequest.updateSessionRules({ removeRuleIds: rules });
  await api.alarms.clear(clockAlarm);
  await api.storage.session.remove(stateKey);
}

async function configure(state) {
  const tabs = await api.tabs.query({ windowId: state.windowId });
  if (!tabs.length) {
    await release();
    return;
  }
  if (!safari) {
    const condition = { tabIds: tabs.map((tab) => tab.id), resourceTypes: ["main_frame"] };
    await api.declarativeNetRequest.updateSessionRules({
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
  }
  for (const tab of tabs) {
    const url = webUrl(tab.url);
    if (url && !isAllowed(url, state.domains)) {
      await api.tabs.update(tab.id, { url: lockedPage }).catch(() => {});
    }
  }
}

async function setClock(state, endsAt) {
  await api.storage.session.set({ [stateKey]: { ...state, endsAt } });
  if (endsAt === null) {
    await api.alarms.clear(clockAlarm);
  } else {
    await api.alarms.create(clockAlarm, { when: endsAt });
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
  if (
    safari &&
    (message.type === "status" || message.type === "start") &&
    !(await api.permissions.contains({ origins: safariSites }))
  )
    return { ok: false };
  if (message.type === "status") return { ok: true, active: Boolean(state) };
  const { sessionId, endsAt } = message;
  if (typeof sessionId !== "string" || !/^[a-f\d-]{36}$/.test(sessionId)) return { ok: false };
  if (message.type === "start") {
    if (state?.sessionId === sessionId) {
      await api.windows.update(state.windowId, { focused: true });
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
    const focusWindow = await api.windows.create({ type: "normal", url: "about:blank" });
    try {
      const tabs = await api.tabs.query({ windowId: focusWindow.id });
      for (let index = 1; index < sites.length; index++) {
        tabs.push(
          await api.tabs.create({ windowId: focusWindow.id, url: "about:blank", active: false }),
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
        await api.tabs.update(tab.id, { url: sites[index].href });
      }
      return { ok: true };
    } catch (error) {
      await release();
      await api.windows.remove(focusWindow.id).catch(() => {});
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

api.runtime.onMessageExternal?.addListener((message, sender, respond) => {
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

api.runtime.onMessage.addListener((message, sender, respond) => {
  if (safari && message?.type === "pace-safari-focus") {
    const url = webUrl(sender.url);
    if (
      url?.origin !== paceOrigin ||
      url.pathname.replace(/\/$/, "") !== "/focus" ||
      (sender.frameId !== undefined && sender.frameId !== 0)
    )
      return false;
    serial(() => handle(message.payload)).then(respond, () => respond({ ok: false }));
    return true;
  }
  if (sender.url !== api.runtime.getURL("popup.html")) return false;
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

api.tabs.onCreated.addListener((tab) => updateWindow(tab.windowId));
api.tabs.onAttached.addListener((_tab, info) => updateWindow(info.newWindowId));
api.tabs.onDetached.addListener((_tab, info) => updateWindow(info.oldWindowId));
api.tabs.onRemoved.addListener((_tab, info) => {
  if (!info.isWindowClosing) updateWindow(info.windowId);
});
api.tabs.onUpdated.addListener((tabId, changes, tab) => {
  if (!changes.url) return;
  void serial(async () => {
    const state = await getActiveState();
    if (state?.windowId !== tab.windowId) return;
    const url = webUrl(changes.url);
    if (url && !isAllowed(url, state.domains)) await api.tabs.update(tabId, { url: lockedPage });
  }).catch(() => {});
});
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === clockAlarm) void serial(getActiveState).catch(() => {});
});
api.windows.onRemoved.addListener((windowId) => {
  void serial(async () => {
    const state = await readState();
    if (state?.windowId === windowId) await release();
  }).catch(() => {});
});

// Safari has no per-tab request rules. Redirect before navigation when possible,
// and use onUpdated above to catch redirects and navigation already in progress.
if (safari) {
  api.webNavigation.onBeforeNavigate.addListener(({ tabId, frameId, url: destination }) => {
    if (frameId !== 0) return;
    void serial(async () => {
      const state = await getActiveState();
      const url = webUrl(destination);
      if (!state || !url || isAllowed(url, state.domains)) return;
      const tab = await api.tabs.get(tabId);
      if (tab.windowId === state.windowId) await api.tabs.update(tabId, { url: lockedPage });
    }).catch(() => {});
  });
}
