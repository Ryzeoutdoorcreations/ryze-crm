"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export type NavItem = { href: string; label: string; icon: string };

const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

/**
 * Phones: a slim top bar and a bottom tab bar (the main screens, big enough for a thumb) with a "More" sheet for the rest.
 * iPad and computer: the full sidebar.
 */
export function AppNav({ items, tabs, user, role, logout }: { items: NavItem[]; tabs: string[]; user: string; role: string; logout: () => Promise<void> }) {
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
      {/* iPad and computer */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-slate-900 text-slate-200 md:flex">
        <Link href="/" className="flex items-center gap-3 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-9 w-9 rounded-lg bg-black object-contain" />
          <span className="text-lg font-bold tracking-tight text-white">Ryze<span className="text-violet-400">OS</span></span>
        </Link>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
          {items.map((n) => link(n, "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-800 aria-[current=page]:bg-violet-700 aria-[current=page]:text-white"))}
        </nav>
        <form action={logout} className="border-t border-slate-800 px-4 py-4 text-sm">
          <Link href="/account" className="block text-slate-200 hover:text-white">{user}</Link>
          <p className="text-xs text-slate-500">{role}</p>
          <button className="mt-2 text-slate-400 hover:text-white">Sign out</button>
        </form>
      </aside>

      {/* Phone: top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-slate-900 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] text-white md:hidden">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-8 w-8 rounded-md bg-black object-contain" />
          <span className="font-bold">Ryze<span className="text-violet-400">OS</span></span>
        </Link>
      </header>

      {/* Phone: bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        style={{ gridTemplateColumns: `repeat(${tabItems.length + 1}, minmax(0, 1fr))` }}>
        {tabItems.map((n) => link(n, "flex flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500 aria-[current=page]:text-violet-700"))}
        <button type="button" onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500">
          <span aria-hidden className="text-lg leading-none">☰</span><span>More</span></button>
      </nav>

      {/* Phone: "More" sheet with everything */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="grid grid-cols-3 gap-2">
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
