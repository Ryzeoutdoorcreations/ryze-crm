"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { barLayout } from "@/lib/bottom-bar";
import { ThemePicker } from "@/components/theme-picker";
import type { Theme } from "@/lib/theme";
import { OfflineBadge, clearOfflineCopies, useOutbox } from "@/components/offline/offline-status";

export type NavItem = { href: string; label: string; icon: string };

const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

/**
 * Every screen size: a slim top bar and a bottom bar with the main screens (4 on a phone, 6 on iPad and computer)
 * and a "More" sheet for the rest, so pages get the full width (David, 2026-11-28: no sidebar).
 */
// Literal class names so Tailwind keeps them (slots 0-8: up to 7 tabs plus AXIS).
const ORDER = {
  base: ["order-[0]", "order-[1]", "order-[2]", "order-[3]", "order-[4]", "order-[5]", "order-[6]", "order-[7]", "order-[8]"],
  md: ["md:order-[0]", "md:order-[1]", "md:order-[2]", "md:order-[3]", "md:order-[4]", "md:order-[5]", "md:order-[6]", "md:order-[7]", "md:order-[8]"],
  lg: ["lg:order-[0]", "lg:order-[1]", "lg:order-[2]", "lg:order-[3]", "lg:order-[4]", "lg:order-[5]", "lg:order-[6]", "lg:order-[7]", "lg:order-[8]"],
};

export function AppNav({ items, tabs, user, role, logout, messages, texts, theme = "light" }: { items: NavItem[]; tabs: string[]; user: string; role: string; logout: () => Promise<void>; messages?: boolean; texts?: boolean; theme?: Theme }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  // Swipe the sheet down (from its top, or anywhere once its list is scrolled to the top) to close it.
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const [dy, setDy] = useState(0);
  useEffect(() => {
    if (!open) return setDy(0);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = body; };
  }, [open]);
  const onStart = (e: React.TouchEvent) => { drag.current = (sheet.current?.scrollTop ?? 0) <= 0 ? { y: e.touches[0].clientY, t: Date.now(), dy: 0 } : null; };
  const onMove = (e: React.TouchEvent) => {
    if (!drag.current) return;
    const d = e.touches[0].clientY - drag.current.y;
    if (d <= 0 && !drag.current.dy) { drag.current = null; return; } // scrolling up through the list: leave it alone
    drag.current.dy = Math.max(d, 0); setDy(drag.current.dy);
  };
  const onEnd = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const fast = d.dy / Math.max(Date.now() - d.t, 1) > 0.5;
    if (d.dy > 90 || (fast && d.dy > 30)) setOpen(false); else setDy(0);
  };
  const badges = useBadges(path, { messages: !!messages, texts: !!texts });
  const waiting = useOutbox().length;
  const [signOutNote, setSignOutNote] = useState(false);
  const tabItems = tabs.map((h) => items.find((i) => i.href === h)).filter(Boolean) as NavItem[];
  // AXIS at the true center of the bar on every screen size (barLayout in nav.ts); without AXIS, the old 4 / all split.
  const hasAxis = tabItems.some((n) => n.href === "/assistant");
  const others = tabItems.filter((n) => n.href !== "/assistant").map((n) => n.href);
  const bar = barLayout(others.length);
  const barPlace = (href: string, i: number) => {
    if (!hasAxis) return i >= 4 ? "hidden md:flex" : "flex";
    const at = (t: keyof typeof bar) => (href === "/assistant" ? bar[t].axis : bar[t].slots[others.indexOf(href)]);
    const b = at("base"), m = at("md"), l = at("lg");
    return [b === null ? "hidden" : `flex ${ORDER.base[b]}`, m === null ? "md:hidden" : `md:flex ${ORDER.md[m]}`, l === null ? "lg:hidden" : `lg:flex ${ORDER.lg[l]}`].join(" ");
  };
  const ready = useTabsReady(tabItems.length);
  // Only the bar's screens load ahead, one by one. The More sheet has ~30 links: loading all of them ahead the moment it opened
  // kept the server busy just as someone was about to tap one.
  const link = (n: NavItem, cls: string, tab = false) => tab && n.href === "/assistant" ? (
    // AXIS in the middle of the bottom bar (David 2026-12-04): a raised glowing circle with AXIS inside, no label.
    <Link key={n.href} href={n.href} prefetch={tab && tabItems.indexOf(n) < ready ? null : false} data-tour-nav={n.href} aria-label="Onyx assistant" aria-current={active(path, n.href) ? "page" : undefined}
      className={`${cls.replace(/\btext-\S+/g, "")} relative !py-0`}>
      <span aria-hidden className="absolute -top-5 grid h-14 w-14 place-items-center rounded-full bg-[conic-gradient(from_200deg,#7c3aed,#c026d3,#38bdf8,#7c3aed)] p-[2.5px] shadow-[0_6px_18px_rgba(124,58,237,0.45)] ring-4 ring-white">
        <span className="grid h-full w-full place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#8b5cf6,#4c1d95)] text-[11px] font-bold tracking-[0.12em] text-white">Onyx</span>
      </span>
    </Link>
  ) : (
    <Link key={n.href} href={n.href} prefetch={tab && tabItems.indexOf(n) < ready ? null : false} data-tour-nav={n.href} aria-current={active(path, n.href) ? "page" : undefined} className={cls}>
      <span aria-hidden className="text-lg leading-none">{n.icon}</span><span>{n.label}</span>
    </Link>
  );
  return (
    <>
      {/* Top bar (all screens) */}
      <header className="sticky top-0 z-30 print:hidden flex items-center gap-2 sm:gap-3 border-b border-white/10 bg-slate-900 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] text-white">
        <Link href="/" prefetch={false} className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-8 w-8 rounded-md bg-black object-contain" />
          <span className={`font-bold ${waiting ? "max-sm:hidden" : "max-[359px]:hidden"}`}>Ryze<span className="text-violet-400">OS</span></span>
        </Link>
        <OfflineBadge />
        {/* AXIS moved from here to the middle of the bottom bar (David 2026-12-04). */}
        {texts && <TextsButton path={path} first count={badges.texts} />}
        {messages && <MessagesButton path={path} first={!texts} count={badges.messages} />}
        <NotificationBell path={path} first={!texts && !messages} count={badges.notifications} />
      </header>

      {/* Bottom bar (all screens): the main screens, big enough for a thumb, plus "More" */}
      <nav className="fixed inset-x-0 bottom-0 z-40 print:hidden border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-4xl lg:max-w-5xl">
        {tabItems.map((n, i) => link(n, `${barPlace(n.href, i)} flex-1 flex-col items-center gap-0.5 py-2 text-[11px] md:text-xs text-slate-500 aria-[current=page]:text-violet-700`, true))}
        <button type="button" data-tour-nav="more" onClick={() => setOpen(true)} className="order-last flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] md:text-xs text-slate-500">
          <span aria-hidden className="text-lg leading-none">☰</span><span>More</span></button>
        </div>
      </nav>

      {/* "More" sheet with everything */}
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/40" />
          <div ref={sheet} onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
            style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: drag.current ? "none" : "transform 0.2s ease-out", overscrollBehavior: "contain" }}
            className="absolute inset-x-0 bottom-0 mx-auto max-h-[85vh] max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="relative mb-3 flex justify-center">
              <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="-my-2 px-8 py-2"><span className="block h-1.5 w-10 rounded-full bg-slate-300" /></button>
              <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute -top-1 right-0 grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600">✕</button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {items.map((n) => link(n, "flex flex-col items-center gap-1 rounded-2xl bg-slate-50 px-2 py-3 text-center text-xs text-slate-700 aria-[current=page]:bg-violet-100 aria-[current=page]:text-violet-800"))}
            </div>
            <div className="mt-4"><ThemePicker theme={theme} compact /></div>
            {/* Report a bug (David 2026-12-07): closes the menu, takes a screenshot of the screen behind it, opens the reporter. */}
            <button type="button" data-tour-nav="report-bug" onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent("ryze:report-bug")); }}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-700">
              <span aria-hidden>🐞</span> Report a bug
            </button>
            {signOutNote && <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {waiting} save{waiting === 1 ? " is" : "s are"} still waiting to upload from this phone. Best to sign out once you have signal and they&apos;re sent. If you sign out now, they wait here and upload the next time you sign in on this phone. Tap Sign out again to go ahead.</p>}
            <form action={logout} className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-sm"
              onSubmit={(e) => {
                // Saves waiting on this phone only upload while this person is signed in: warn once, then allow.
                if (waiting && !signOutNote) { e.preventDefault(); setSignOutNote(true); return; }
                void clearOfflineCopies();
              }}>
              <Link href="/account" prefetch={false} className="text-slate-700">{user} <span className="text-xs text-slate-500">· {role}</span></Link>
              <button className="rounded-full border border-slate-300 px-4 py-1.5 text-slate-600">Sign out</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * How many of the bottom bar's screens may load ahead: none while the screen opens, then one more every 400 ms.
 * All at once, every page open sent the server 8 to 16 requests together. It starts extra copies of itself for a burst like
 * that, and one that is still starting can take many seconds to answer (14 s measured live, speed check 2026-12-23).
 */
function useTabsReady(count: number) {
  const [ready, setReady] = useState(0);
  useEffect(() => {
    if (ready >= count) return;
    const t = setTimeout(() => setReady((n) => n + 1), ready ? 400 : 1500);
    return () => clearTimeout(t);
  }, [ready, count]);
  return ready;
}

type Badges = { notifications: number; messages: number; texts: number };

/**
 * The top bar's counts, fetched together from /api/badges: once when the page changes (which also clears notifications
 * pointing at that page), every 30 seconds while the app is on screen, and when it comes back on screen.
 * One request instead of three keeps the server free for the taps that matter (speed pass, 2026-12-03).
 */
function useBadges(path: string, want: { messages: boolean; texts: boolean }) {
  const [b, setB] = useState<Badges>({ notifications: 0, messages: 0, texts: 0 });
  const wantKey = [want.messages && "messages", want.texts && "texts"].filter(Boolean).join(",");
  useEffect(() => {
    let live = true;
    const check = async (withPath = false) => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/badges?want=${wantKey}${withPath ? `&path=${encodeURIComponent(path)}` : ""}`, { cache: "no-store" });
        if (r.ok && live) setB(await r.json());
      } catch {}
    };
    void check(true);
    const tick = () => void check();
    const t = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { live = false; clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [path, wantKey]);
  return b;
}

/** Top-right 💬 with the unread count (team messages). The Messages screen updates it live. */
function MessagesButton({ path, first, count }: { path: string; first: boolean; count: number }) {
  const [live, setLive] = useState<number | null>(null);
  const inMessages = path.startsWith("/messages");
  useEffect(() => {
    const onCount = (e: Event) => setLive(Number((e as CustomEvent).detail) || 0);
    window.addEventListener("ryze:unread", onCount);
    return () => window.removeEventListener("ryze:unread", onCount);
  }, []);
  // The Messages screen's own count wins while it's open; elsewhere the 30-second check does.
  useEffect(() => { if (!inMessages) setLive(null); }, [inMessages, count]);
  const n = inMessages && live !== null ? live : count;
  return (
    <Link href="/messages" prefetch={false} aria-label={n ? `Messages, ${n} unread` : "Messages"} aria-current={inMessages ? "page" : undefined}
      className={`relative ${first ? "ml-auto" : ""} flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-white/10 aria-[current=page]:bg-white/15`}>
      <span aria-hidden>💬</span>
      {n > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[11px] font-bold leading-5 text-white">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}

/** Top-right 📱 with unread customer texts (GoHighLevel). */
function TextsButton({ path, first, count: n }: { path: string; first: boolean; count: number }) {
  const here = path.startsWith("/texts");
  return (
    <Link href="/texts" prefetch={false} aria-label={n ? `Customer texts, ${n} unread` : "Customer texts"} aria-current={here ? "page" : undefined}
      className={`relative ${first ? "ml-auto" : ""} flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-white/10 aria-[current=page]:bg-white/15`}>
      <span aria-hidden>📱</span>
      {n > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[11px] font-bold leading-5 text-white">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}

type Note = { id: string; kind: string; title: string; body: string; url: string; readAt: string | null; createdAt: string };

function ago(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  if (mins < 48 * 60) return "Yesterday";
  return d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" });
}

/**
 * Top-right 🔔 (David, 2026-12-01): every notification meant for this person (new leads, approvals, finished jobs,
 * approved quotes…) with the unread count. Tap one to open it; opening a page also clears the ones pointing at it.
 */
function NotificationBell({ path, first, count }: { path: string; first: boolean; count: number }) {
  const router = useRouter();
  const [n, setN] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Note[] | null>(null);
  useEffect(() => setN(count), [count]);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/notifications", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) { setItems(d.items); setN(d.unread); } }).catch(() => {});
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => { live = false; window.removeEventListener("keydown", esc); };
  }, [open]);
  const mark = async (body: { ids: string[] } | { all: true }) => {
    try { const r = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (r.ok) setN((await r.json()).unread ?? 0); } catch {}
  };
  const openOne = (x: Note) => {
    if (!x.readAt) {
      setItems((l) => l?.map((y) => (y.id === x.id ? { ...y, readAt: new Date().toISOString() } : y)) ?? null);
      void mark({ ids: [x.id] });
    }
    setOpen(false);
    if (x.url !== path) router.push(x.url);
  };
  const markAll = () => {
    setItems((l) => l?.map((y) => (y.readAt ? y : { ...y, readAt: new Date().toISOString() })) ?? null);
    setN(0);
    void mark({ all: true });
  };
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={n ? `Notifications, ${n} unread` : "Notifications"} aria-expanded={open}
        className={`relative ${first ? "ml-auto" : ""} flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl hover:bg-white/10 aria-expanded:bg-white/15`}>
        <span aria-hidden>🔔</span>
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[11px] font-bold leading-5 text-white">{n > 99 ? "99+" : n}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Notifications">
          <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/30 md:bg-transparent" />
          <div className="absolute inset-x-2 top-[calc(max(0.625rem,env(safe-area-inset-top))+2.75rem)] flex max-h-[calc(100dvh-max(0.625rem,env(safe-area-inset-top))-8.5rem)] flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl ring-1 ring-black/5 md:left-auto md:right-4 md:w-[24rem] md:max-h-[70vh]">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold">Notifications</h2>
              <div className="flex items-center gap-1">
                {n > 0 && <button type="button" onClick={markAll} className="rounded-full px-3 py-1.5 text-sm font-medium text-violet-700 hover:bg-violet-50">Mark all read</button>}
                <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600">✕</button>
              </div>
            </div>
            <div className="overflow-y-auto overscroll-contain">
              {items === null ? <p className="px-4 py-8 text-center text-sm text-slate-500">Loading…</p>
                : !items.length ? (
                  <div className="px-6 py-10 text-center">
                    <p className="text-3xl" aria-hidden>🔔</p>
                    <p className="mt-2 font-medium">You&apos;re all caught up</p>
                    <p className="mt-1 text-sm text-slate-500">New leads, approvals, finished jobs and approved quotes meant for you show up here.</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {items.map((x) => (
                      <li key={x.id}>
                        <button type="button" onClick={() => openOne(x)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${x.readAt ? "" : "bg-violet-50/60"}`}>
                          <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${x.readAt ? "bg-transparent" : "bg-violet-600"}`} />
                          <span className="min-w-0 flex-1">
                            <span className={`block text-sm ${x.readAt ? "text-slate-700" : "font-semibold"}`}>{x.title}</span>
                            <span className={`mt-0.5 block text-sm text-slate-500 ${x.body.includes("\n") ? "whitespace-pre-line line-clamp-8" : "line-clamp-2"}`}>{x.body}</span>
                            <span className="mt-1 block text-xs text-slate-400">{ago(x.createdAt)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
