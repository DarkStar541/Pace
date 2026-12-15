// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const worker = readFileSync(
  new URL("../../extensions/pace-focus/background.js", import.meta.url),
  "utf8",
);
const sessionId = "d1213e20-f394-4b36-bb7a-1431cb4baeb6";
const app = "https://paces.lovable.app/focus";

it.each([false, true])(
  "restricts Focus tabs and releases at expiry (Safari: %s)",
  async (safari) => {
    const rules: { addRules?: unknown; removeRuleIds: number[] }[] = [];
    const tickets: Record<string, unknown> = {};
    const tabs = [
      { id: 1, windowId: 1, url: "https://personal.example/" },
      { id: 2, windowId: 2, url: "about:blank" },
    ];
    const create = vi.fn(async () => ({ id: 2 }));
    const createAlarm = vi.fn();
    const clearAlarm = vi.fn();
    const setTabUrl = vi.fn(async (id: number, update: { url: string }) => {
      const tab = tabs.find((entry) => entry.id === id);
      if (tab) tab.url = update.url;
    });
    type Sender = { url: string; frameId: number };
    type Response = { ok: boolean; active?: boolean };
    type Listener = (
      message: object,
      sender: Sender,
      respond: (reply: Response) => void,
    ) => boolean;
    const internal = vi.fn<(listener: Listener) => void>();
    const navigate =
      vi.fn<(listener: (event: { tabId: number; frameId: number; url: string }) => void) => void>();
    const permissions = vi.fn(async () => true);
    const external = vi.fn<(listener: Listener) => void>();
    const alarm = vi.fn<(listener: (event: { name: string }) => void) => void>();
    const created = vi.fn<(listener: (tab: { id: number; windowId: number }) => void) => void>();
    const event = { addListener: vi.fn() };
    let now = 1000;
    runInNewContext(worker, {
      URL,
      Date: { now: () => now },
      [safari ? "browser" : "chrome"]: {
        ...(safari && {
          permissions: { contains: permissions },
          webNavigation: { onBeforeNavigate: { addListener: navigate } },
        }),
        runtime: {
          getURL: (path: string) => `chrome-extension://pace/${path}`,
          onMessageExternal: { addListener: external },
          onMessage: { addListener: internal },
        },
        storage: {
          session: {
            get: async (key: string) => ({ [key]: tickets[key] }),
            set: async (values: object) => Object.assign(tickets, values),
            remove: async (key: string) => delete tickets[key],
          },
        },
        declarativeNetRequest: {
          updateSessionRules: async (change: (typeof rules)[number]) => rules.push(change),
        },
        windows: { create, update: vi.fn(), remove: vi.fn(), onRemoved: event },
        tabs: {
          get: async (id: number) => tabs.find((tab) => tab.id === id),
          query: async ({ windowId }: { windowId: number }) =>
            tabs.filter((tab) => tab.windowId === windowId),
          update: setTabUrl,
          create: async ({ windowId }: { windowId: number }) => {
            const tab = { id: tabs.length + 1, windowId, url: "about:blank" };
            tabs.push(tab);
            return tab;
          },
          onCreated: { addListener: created },
          onUpdated: event,
          onAttached: event,
          onDetached: event,
          onRemoved: event,
        },
        alarms: { create: createAlarm, clear: clearAlarm, onAlarm: { addListener: alarm } },
      },
    });
    const receive = (safari ? internal : external).mock.calls[0]![0];
    const wrap = (message: object) =>
      safari ? { type: "pace-safari-focus", payload: message } : message;
    const send = (message: object) =>
      new Promise<Response>((resolve) => receive(wrap(message), { url: app, frameId: 0 }, resolve));

    const start = {
      type: "start",
      sessionId,
      endsAt: 5000,
      sites: ["https://docs.example/notes", "https://school.example/course"],
    };
    expect(
      receive(wrap(start), { url: "https://outside.example/focus", frameId: 0 }, vi.fn()),
    ).toBe(false);
    expect(receive(wrap(start), { url: app, frameId: 1 }, vi.fn())).toBe(false);
    if (safari) {
      permissions.mockResolvedValueOnce(false);
      expect(await send(start)).toEqual({ ok: false });
    }
    expect(await send(start)).toEqual({ ok: true });
    expect(await send(start)).toEqual({ ok: true });
    expect(create).toHaveBeenCalledTimes(1);
    if (!safari)
      expect(rules.at(-1)?.addRules).toMatchObject([
        { action: { type: "block" }, condition: { tabIds: [2, 3], resourceTypes: ["main_frame"] } },
        {
          action: { type: "allow" },
          condition: { requestDomains: ["docs.example", "school.example"] },
        },
      ]);
    expect(setTabUrl).toHaveBeenCalledWith(2, { url: start.sites[0] });
    expect(setTabUrl).toHaveBeenCalledWith(3, { url: start.sites[1] });
    expect(createAlarm).toHaveBeenCalledWith("pace-focus-end", { when: 5000 });

    const tab = { id: 4, windowId: 2, url: "https://outside.example/" };
    tabs.push(tab);
    created.mock.calls[0]![0](tab);
    await send({ type: "status" });
    if (!safari)
      expect(rules.at(-1)?.addRules).toMatchObject([
        { condition: { tabIds: [2, 3, 4] } },
        { condition: { tabIds: [2, 3, 4] } },
      ]);
    expect(tab.url).toBe("chrome-extension://pace/outside.html");
    if (safari) {
    setTabUrl.mockClear();
      const before = navigate.mock.calls[0]![0];
      before({ tabId: 1, frameId: 0, url: "https://outside.example/" });
      before({ tabId: 2, frameId: 1, url: "https://outside.example/" });
      before({ tabId: 3, frameId: 0, url: "https://school.example/course/2" });
      before({ tabId: 4, frameId: 0, url: "https://outside.example/" });
      await send({ type: "status" });
    expect(setTabUrl.mock.calls).toEqual([
        [4, { url: "chrome-extension://pace/outside.html" }],
      ]);
      expect(rules).toEqual([]);
    }

    expect(await send({ type: "clock", sessionId, endsAt: null })).toEqual({ ok: true });
    now = 6000;
    expect(await send({ type: "status" })).toEqual({ ok: true, active: true });
    expect(clearAlarm).toHaveBeenCalledWith("pace-focus-end");
    expect(await send({ type: "clock", sessionId, endsAt: 10000 })).toEqual({ ok: true });
    now = 10500;
    alarm.mock.calls[0]![0]({ name: "pace-focus-end" });
    expect(await send({ type: "status" })).toEqual({ ok: true, active: false });
    if (safari) {
      setTabUrl.mockClear();
      navigate.mock.calls[0]![0]({ tabId: 4, frameId: 0, url: "https://outside.example/" });
      await send({ type: "status" });
      expect(setTabUrl).not.toHaveBeenCalled();
    } else expect(rules.at(-1)).toEqual({ removeRuleIds: [1, 2] });
  },
);
