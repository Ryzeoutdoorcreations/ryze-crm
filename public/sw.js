// RyzeOS service worker: shows message notifications and opens the conversation when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "RyzeOS", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    if (typeof d.badge === "number" && self.navigator.setAppBadge) { try { await self.navigator.setAppBadge(d.badge); } catch {} }
    await self.registration.showNotification(d.title || "RyzeOS", {
      body: d.body || "", tag: d.tag, renotify: !!d.tag, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: d.url || "/messages" },
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/messages", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) { await c.focus(); if ("navigate" in c) await c.navigate(url); return; }
    }
    await self.clients.openWindow(url);
  })());
});
