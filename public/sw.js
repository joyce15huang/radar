// Minimal PWA service worker: makes the app installable and gives a graceful
// offline page. HTML/navigations are network-first (never serve stale SSR);
// content-hashed static assets are cached-first.
const CACHE = "blip-v2";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  const url = new URL(req.url);
  const isStatic =
    url.origin === self.location.origin && /\.(png|svg|ico|woff2?|css|js)$/.test(url.pathname);
  if (isStatic) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req)
            .then((res) => {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
              return res;
            })
            .catch(() => hit),
      ),
    );
  }
});

// Notifications (Web Push).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "Paika", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Paika", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag,
      // An invite: answer right from the notification.
      actions: data.answerEventId
        ? [
            { action: "in", title: "I'm in" },
            { action: "maybe", title: "Maybe" },
          ]
        : [],
      data: {
        url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/",
        answerEventId: typeof data.answerEventId === "string" ? data.answerEventId : null,
      },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data || {};
  const url = d.url || "/";
  // I'm in / Maybe tapped: answer without opening the app, then confirm quietly.
  if ((event.action === "in" || event.action === "maybe") && d.answerEventId) {
    event.waitUntil(
      fetch("/api/answer", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: d.answerEventId, answer: event.action }),
      })
        .then((r) => r.json())
        .then((res) =>
          self.registration.showNotification(res && res.ok ? (event.action === "in" ? "You're in" : "Marked maybe") : "Couldn't answer", {
            body: res && res.ok ? event.notification.body : "Open the plan to answer.",
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: event.notification.tag,
            data: { url },
          }),
        )
        .catch(() => self.clients.openWindow(url)),
    );
    return;
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
