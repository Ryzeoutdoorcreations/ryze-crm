"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export type NavItem = { href: string; label: string; icon: string };

const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

/**
 * Every screen size: a slim top bar and a bottom bar with the main screens (4 on a phone, 6 on iPad and computer)
 * and a "More" sheet for the rest, so pages get the full width (David, 2026-11-28: no sidebar).
 */
export function AppNav({ items, tabs, user, role, logout, messages }: { items: NavItem[]; tabs: string[]; user: string; role: string; logout: () => Promise<void>; messages?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const tabItems = tabs.map((h) => items.find((i) => i.href === h)).filter(Boolean) as NavItem[];
  const link = (n: NavItem, cls: string) => (
    <Link key={n.href} href={n.href} aria-current={active(path, n.href) ? "page" : undefined} className={cls}>
      <span aria-hidden className="text-lg leading-none">{n.icon}</span><span>{n.label}</span>
    </Link>
  );
  return (
    <>
      {/* Top bar (all screens) */}
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-slate-900 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] text-white">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-8 w-8 rounded-md bg-black object-contain" />
          <span className="font-bold">Ryze<span className="text-violet-400">OS</span></span>
        </Link>
        {messages && <MessagesButton path={path} />}
      </header>

      {/* Bottom bar (all screens): the main screens, big enough for a thumb, plus "More" */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-4xl">
        {tabItems.map((n, i) => link(n, `${i >= 4 ? "hidden md:flex" : "flex"} flex-1 flex-col items-center gap-0.5 py-2 text-[11px] md:text-xs text-slate-500 aria-[current=page]:text-violet-700`))}
        <button type="button" onClick={() => setOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] md:text-xs text-slate-500">
          <span aria-hidden className="text-lg leading-none">☰</span><span>More</span></button>
        </div>
      </nav>

      {/* "More" sheet with everything */}
      {open && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[85vh] max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {items.map((n) => link(n, "flex flex-col items-center gap-1 rounded-2xl bg-slate-50 px-2 py-3 text-center text-xs text-slate-700 aria-[current=page]:bg-violet-100 aria-[current=page]:text-violet-800"))}
            </div>
            <form action={logout} className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
              <Link href="/account" className="text-slate-700">{user} <span className="text-xs text-slate-500">· {role}</span></Link>
              <button className="rounded-full border border-slate-300 px-4 py-1.5 text-slate-600">Sign out</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/** Top-right 💬 with the unread count (team messages). Checks every 30 seconds; the Messages screen updates it live. */
function MessagesButton({ path }: { path: string }) {
  const [n, setN] = useState(0);
  const inMessages = path.startsWith("/messages");
  useEffect(() => {
    const onCount = (e: Event) => setN(Number((e as CustomEvent).detail) || 0);
    window.addEventListener("ryze:unread", onCount);
    if (inMessages) return () => window.removeEventListener("ryze:unread", onCount);
    const check = async () => {
      if (document.hidden) return;
      try { const r = await fetch("/api/messages/unread", { cache: "no-store" }); if (r.ok) setN((await r.json()).total ?? 0); } catch {}
    };
    void check();
    const t = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => { window.removeEventListener("ryze:unread", onCount); clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [inMessages]);
  return (
    <Link href="/messages" aria-label={n ? `Messages, ${n} unread` : "Messages"} aria-current={inMessages ? "page" : undefined}
      className="relative ml-auto flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-white/10 aria-[current=page]:bg-white/15">
      <span aria-hidden>💬</span>
      {n > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[11px] font-bold leading-5 text-white">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}
