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

it("restricts only Focus-window tabs and releases blocking when the timer ends", async () => {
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
  type Listener = (message: object, sender: Sender, respond: (reply: Response) => void) => boolean;
  const external = vi.fn<(listener: Listener) => void>();
  const alarm = vi.fn<(listener: (event: { name: string }) => void) => void>();
  const created = vi.fn<(listener: (tab: { id: number; windowId: number }) => void) => void>();
  const event = { addListener: vi.fn() };
  let now = 1000;
  runInNewContext(worker, {
    URL,
    Date: { now: () => now },
    chrome: {
      runtime: {
        getURL: (path: string) => `chrome-extension://pace/${path}`,
        onMessageExternal: { addListener: external },
        onMessage: event,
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
  const receive = external.mock.calls[0]![0];
  const send = (message: object) =>
    new Promise<Response>((resolve) => receive(message, { url: app, frameId: 0 }, resolve));

  const start = {
    type: "start",
    sessionId,
    endsAt: 5000,
    sites: ["https://docs.example/notes", "https://school.example/course"],
  };
  expect(receive(start, { url: "https://outside.example/focus", frameId: 0 }, vi.fn())).toBe(false);
  expect(receive(start, { url: app, frameId: 1 }, vi.fn())).toBe(false);
  expect(await send(start)).toEqual({ ok: true });
  expect(await send(start)).toEqual({ ok: true });
  expect(create).toHaveBeenCalledTimes(1);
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
  expect(rules.at(-1)?.addRules).toMatchObject([
    { condition: { tabIds: [2, 3, 4] } },
    { condition: { tabIds: [2, 3, 4] } },
  ]);
  expect(tab.url).toBe("chrome-extension://pace/outside.html");

  expect(await send({ type: "clock", sessionId, endsAt: null })).toEqual({ ok: true });
  now = 6000;
  expect(await send({ type: "status" })).toEqual({ ok: true, active: true });
  expect(clearAlarm).toHaveBeenCalledWith("pace-focus-end");
  expect(await send({ type: "clock", sessionId, endsAt: 10000 })).toEqual({ ok: true });
  now = 10500;
  alarm.mock.calls[0]![0]({ name: "pace-focus-end" });
  expect(await send({ type: "status" })).toEqual({ ok: true, active: false });
  expect(rules.at(-1)).toEqual({ removeRuleIds: [1, 2] });
});
