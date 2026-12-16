/* global self, caches */
const CACHE = "pace-static-v1";
const fixed = new Set([
  "/pace-icon.svg",
  "/favicon.ico",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
  "/pace-192.png",
  "/pace-512.png",
]);
const isStatic = (path) =>
  fixed.has(path) || /^\/assets\/[\w.-]+-[\w-]{6,}\.(js|css|woff2|svg|png|webp)$/.test(path);

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("pace-static-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pace is offline</title><body style="font:1rem system-ui;margin:clamp(1.5rem,8vw,5rem)"><h1>Pace is offline</h1><p>Reconnect to open your workspace.</p><p><a href="">Try again</a></p></body></html>',
            {
              status: 503,
              headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" },
            },
          ),
      ),
    );
    return;
  }
  if (!isStatic(url.pathname) || url.search || request.headers.has("authorization")) return;
  // Keep the network response streaming while the cache is written. Private
  // browsing or a full disk may disable Cache Storage entirely.
  const result = (async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    if (cache && !fixed.has(url.pathname)) {
      const cached = await cache.match(request).catch(() => null);
      if (cached) return { response: cached };
    }
    try {
      const response = await fetch(request);
      if (
        cache && response.ok && response.type === "basic" && !response.redirected &&
        !/private|no-store/i.test(response.headers.get("cache-control") || "")
      ) {
        return { response, write: cache.put(request, response.clone()).catch(() => {}) };
      }
      return { response };
    } catch {
      const cached = await cache?.match(request).catch(() => null);
      return { response: cached || Response.error() };
    }
  })();
  event.respondWith(result.then(({ response }) => response));
  event.waitUntil(result.then(({ write }) => write));
});

// Only same-origin app paths may be opened from a notification.
const safePath = (value) =>
  typeof value === "string" && /^\/(?!\/)[\w\-/]*$/.test(value) ? value : "/dashboard";

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(safePath(event.notification.data?.path), self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin === target.origin) {
          await client.navigate(target.href);
          return client.focus();
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    /* Malformed payloads are dropped, never shown as an empty alert. */
    return;
  }
  // The first release pushed only { type: "deadline" }; keep it working.
  if (payload?.type === "deadline" && !payload.title)
    payload = {
      title: "Pace deadline reminder",
      body: "Check your calendar for tasks due today.",
      url: "/calendar",
      tag: "pace-deadlines",
    };
  if (typeof payload?.title !== "string" || typeof payload?.body !== "string") return;
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: typeof payload.tag === "string" ? payload.tag : "pace-reminder",
      icon: "/pace-192.png",
      badge: "/pace-192.png",
      data: { path: safePath(payload.url) },
    }),
  );
});
