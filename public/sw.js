// RyzeOS service worker.
// 1. Shows message notifications and opens the conversation when one is tapped.
// 2. No signal: keeps copies of the screens people open (and the ones src/app/api/offline/pages lists: today's
//    appointments, their customers and drawings) so they still open with no signal. The network always wins when
//    there is one; a saved copy is only used when the page can't be reached.
// Saves made with no signal are NOT handled here: they wait in the page's outbox (src/lib/offline).
const VERSION = "3";
const PAGES = "ryze-pages-v1", STATIC = "ryze-static-v1", INDEX = "ryze-pages-index-v1";
const KEEP = [PAGES, STATIC, INDEX];
const OFFLINE = "/offline.html";
const INDEX_URL = "/__offline-index.json";
const MAX_PAGES = 80;
const SLOW_MS = 10000; // a signal this weak: show the saved copy (if there is one) instead of a spinner

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, "/ryze-logo.png", "/icon-192.png"])).catch(() => {}));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("ryze-") && !KEEP.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

// ───── push notifications ─────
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

// ───── saved copies for no signal ─────
// Screens that are never saved: sign-in, customer-facing links, the API, one-time pages.
const NEVER = /^\/(api|login|logout|portal|book|meet|meetings|q|p|c|co|i|po|bbq|onboarding|privacy|support|account\/password|_next)(\/|$)/;
const pageKey = (u) => { const url = new URL(u, self.location.origin); url.searchParams.delete("_rsc"); url.hash = ""; return url.pathname + url.search; };
const savable = (res) => res && res.ok && res.status === 200 && !res.redirected && res.type === "basic" && (res.headers.get("content-type") || "").includes("text/html");

async function readIndex() {
  try { const r = await (await caches.open(INDEX)).match(INDEX_URL); return r ? await r.json() : {}; } catch { return {}; }
}
let indexQueue = Promise.resolve();
// One change at a time, so two pages saving at once don't lose each other's line.
function editIndex(fn) {
  indexQueue = indexQueue.then(async () => {
    const idx = await readIndex();
    const drop = fn(idx) || [];
    const keys = Object.keys(idx);
    if (keys.length > MAX_PAGES) keys.sort((a, b) => (idx[a].savedAt || 0) - (idx[b].savedAt || 0)).slice(0, keys.length - MAX_PAGES).forEach((k) => { drop.push(k); delete idx[k]; });
    const pages = await caches.open(PAGES);
    for (const k of drop) await pages.delete(k);
    await (await caches.open(INDEX)).put(INDEX_URL, new Response(JSON.stringify(idx), { headers: { "content-type": "application/json" } }));
  }).catch(() => {});
  return indexQueue;
}

async function savePage(key, res, label, order) {
  const html = await res.clone().text();
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || "";
  const savedAt = Date.now();
  const headers = new Headers(res.headers);
  headers.set("x-ryze-saved-at", String(savedAt));
  await (await caches.open(PAGES)).put(key, new Response(html, { status: 200, headers }));
  await editIndex((idx) => {
    const old = idx[key] || {};
    idx[key] = { label: label || old.label || "", order: order ?? old.order, title, savedAt };
  });
  return html;
}

// What each open screen was served from, so the page can say "saved copy from 7:42 AM".
const servedFrom = new Map();

async function page(e) {
  const req = e.request;
  const key = pageKey(req.url);
  const pages = await caches.open(PAGES);
  const net = fetch(req);
  // The screen shows as it arrives and its copy is saved on the side. (Waiting for the save first held every page back until
  // all of it had been downloaded and written to the phone: speed check 2026-12-23.)
  e.waitUntil(net.then((res) => (savable(res) ? savePage(key, res.clone()) : null)).catch(() => {}));
  const saved = await pages.match(key);
  try {
    if (!saved) return await net;
    return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), SLOW_MS))]);
  } catch {
    const copy = saved || (await pages.match(key, { ignoreSearch: true }));
    if (copy) {
      if (e.resultingClientId) servedFrom.set(e.resultingClientId, Number(copy.headers.get("x-ryze-saved-at")) || 0);
      return copy;
    }
    return (await caches.match(OFFLINE)) || Response.error();
  }
}

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") (await caches.open(STATIC)).put(req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Built files never change at the same address: keep them once seen.
  if (url.pathname.startsWith("/_next/static/") || url.pathname === OFFLINE || /^\/(ryze-logo|icon-192|icon-512)\.png$/.test(url.pathname)) {
    e.respondWith(cacheFirst(req));
    return;
  }
  if (req.mode === "navigate") {
    if (NEVER.test(url.pathname)) { e.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE)) || Response.error())); return; }
    e.respondWith(page(e));
  }
});

// Save a list of screens (and the built files they need) ahead of time.
async function precache(list) {
  let saved = 0;
  const statics = new Set();
  const stat = await caches.open(STATIC);
  for (const [order, { url, label }] of list.entries()) {
    try {
      const key = pageKey(url);
      if (NEVER.test(new URL(key, self.location.origin).pathname)) continue;
      const res = await fetch(key, { credentials: "same-origin", headers: { accept: "text/html" } });
      if (!savable(res)) continue;
      const html = await savePage(key, res, label, order);
      // script tags name them in full; the page data names lazy-loaded parts as "static/chunks/…"
      for (const m of html.matchAll(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\s\\]+/g)) statics.add(("/_next/" + m[0].replace(/^\/_next\//, "")).replace(/\[/g, "%5B").replace(/\]/g, "%5D"));
      saved++;
    } catch { /* no signal or a page that failed: try next time */ }
  }
  for (const s of statics) {
    try { if (!(await stat.match(s))) { const r = await fetch(s); if (r.ok) await stat.put(s, r); } } catch {}
  }
  // Built files from old app versions pile up: keep the newest 800 (oldest are first in the list).
  try {
    const keys = (await stat.keys()).filter((k) => new URL(k.url).pathname.startsWith("/_next/"));
    for (const k of keys.slice(0, Math.max(0, keys.length - 800))) await stat.delete(k);
  } catch {}
  return saved;
}

self.addEventListener("message", (e) => {
  const d = e.data || {};
  const reply = (m) => e.source && e.source.postMessage(m);
  if (d.type === "precache" && Array.isArray(d.pages)) {
    e.waitUntil(precache(d.pages).then((saved) => reply({ type: "precached", saved })));
  } else if (d.type === "served-from") {
    const id = e.source && e.source.id;
    reply({ type: "served-from", savedAt: (id && servedFrom.get(id)) || 0 });
    if (id) servedFrom.delete(id);
  } else if (d.type === "clear") {
    // signing out: nobody else on this phone should see the saved screens
    e.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(INDEX)]).then(() => reply({ type: "cleared" })));
  } else if (d.type === "version") reply({ type: "version", version: VERSION });
});
