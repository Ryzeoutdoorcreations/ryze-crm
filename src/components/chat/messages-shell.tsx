"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ChatMsg, ChatSummary } from "@/lib/chat";
import { Avatar, getJson, shortTime } from "./util";

type Watcher = { channelId: string; after: () => string | null; looking: () => boolean; onMessages: (m: ChatMsg[], now: string) => void; onGone: () => void };
type Ctx = { watch: (w: Watcher) => () => void; pollNow: () => void; channels: ChatSummary[] };
const ShellCtx = createContext<Ctx | null>(null);
export const useShell = () => useContext(ShellCtx)!;

type Poll = { channels: ChatSummary[]; total: number; messages?: ChatMsg[]; now: string };

/** Tells the top bar's Messages button (and the app icon) how many messages are unread. */
export function announceUnread(total: number) {
  window.dispatchEvent(new CustomEvent("ryze:unread", { detail: total }));
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try { if (total > 0) void nav.setAppBadge?.(total).catch(() => {}); else void nav.clearAppBadge?.().catch(() => {}); } catch {}
}

/**
 * The Messages screen: conversation list on the left (the whole screen on a phone) and the open conversation.
 * It fills the space between the top bar and the bottom tabs, and the whole screen while the keyboard is up.
 * Everything stays live by checking for new messages every few seconds while the screen is open.
 */
export function MessagesShell({ initial, initialTotal, canCreate, children }: { initial: ChatSummary[]; initialTotal: number; canCreate: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [channels, setChannels] = useState(initial);
  const [box, setBox] = useState<React.CSSProperties>({ top: 56, bottom: 64 });
  const [full, setFull] = useState(false);
  const watcher = useRef<Watcher | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const lastActivity = useRef(Date.now());
  const lastTop = useRef("");
  const activeId = path.match(/^\/messages\/([^/]+)/)?.[1];
  const inConv = !!activeId;
  const inConvRef = useRef(inConv);
  const fitRef = useRef<() => void>(() => {});
  useEffect(() => { inConvRef.current = inConv; fitRef.current(); }, [inConv]);

  useEffect(() => { setChannels(initial); }, [initial]);
  useEffect(() => { announceUnread(initialTotal); }, [initialTotal]);

  const poll = useCallback(async () => {
    clearTimeout(timer.current);
    if (busy.current) return;
    const w = watcher.current;
    if (!document.hidden) {
      busy.current = true;
      try {
        const q = new URLSearchParams();
        if (w) { q.set("c", w.channelId); const a = w.after(); if (a) q.set("after", a); if (w.looking()) q.set("v", "1"); }
        const r = await getJson<Poll>(`/api/messages/poll?${q}`);
        const top = r.channels.reduce((m, c) => (c.lastAt > m ? c.lastAt : m), "");
        if (top !== lastTop.current) { if (lastTop.current) lastActivity.current = Date.now(); lastTop.current = top; }
        setChannels(r.channels);
        announceUnread(r.total);
        if (w && w === watcher.current && r.messages) w.onMessages(r.messages, r.now);
      } catch (e) {
        if ((e as { status?: number }).status === 404 && w) w.onGone();
        if ((e as Error).message === "Please sign in again.") { router.push("/login"); return; }
      } finally { busy.current = false; }
    }
    // Check often while people are chatting, and ease off when it's quiet (saves phone battery and server time).
    const quiet = Date.now() - lastActivity.current;
    const every = watcher.current ? (quiet < 120_000 ? 2000 : quiet < 600_000 ? 4000 : 8000) : (quiet < 120_000 ? 4000 : 10_000);
    timer.current = setTimeout(poll, every);
  }, [router]);

  useEffect(() => {
    timer.current = setTimeout(poll, 3000);
    const wake = () => { if (!document.hidden) { lastActivity.current = Date.now(); void poll(); } };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    return () => { clearTimeout(timer.current); document.removeEventListener("visibilitychange", wake); window.removeEventListener("focus", wake); window.removeEventListener("online", wake); };
  }, [poll]);

  const watch = useCallback((w: Watcher) => { watcher.current = w; lastActivity.current = Date.now(); return () => { if (watcher.current === w) watcher.current = null; }; }, []);

  // Fit between the top bar and the bottom tabs; take the whole visible screen while the keyboard is open.
  useEffect(() => {
    const vv = window.visualViewport;
    const fit = () => {
      const top = document.querySelector("header")?.getBoundingClientRect().height ?? 56;
      const bottom = document.querySelector("body > div nav.fixed")?.getBoundingClientRect().height ?? 64;
      const touch = matchMedia("(pointer: coarse)").matches;
      const typing = touch && document.activeElement?.tagName === "TEXTAREA";
      const keyboard = vv ? window.innerHeight - vv.height > 120 : false;
      const safeTop = "env(safe-area-inset-top)", safeBottom = "env(safe-area-inset-bottom)";
      // On a phone, an open conversation uses the whole screen like a texting app (‹ goes back to the list).
      const phoneChat = inConvRef.current && window.innerWidth < 768;
      if (vv && (keyboard || typing)) { setFull(true); setBox({ top: vv.offsetTop, height: vv.height, paddingTop: vv.offsetTop ? 0 : safeTop }); }
      else if (phoneChat) { setFull(true); setBox({ top: 0, bottom: 0, paddingTop: safeTop, paddingBottom: safeBottom }); }
      else { setFull(false); setBox({ top, bottom }); }
    };
    fitRef.current = fit;
    fit();
    const late = () => setTimeout(fit, 60);
    vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit); window.addEventListener("resize", fit);
    document.addEventListener("focusin", late); document.addEventListener("focusout", late);
    return () => { vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit); window.removeEventListener("resize", fit);
      document.removeEventListener("focusin", late); document.removeEventListener("focusout", late); };
  }, []);

  // Keep this device's notifications working (re-registers quietly if they were turned on before).
  useEffect(() => { void import("./push-toggle").then((m) => m.refreshPush()); }, []);

  return (
    <ShellCtx.Provider value={{ watch, pollNow: () => { lastActivity.current = Date.now(); void poll(); }, channels }}>
      <div className={`fixed inset-x-0 flex bg-white ${full ? "z-50" : "z-20"}`} style={box}>
        <aside className={`${inConv ? "hidden md:flex" : "flex"} w-full flex-col border-r border-slate-200 bg-white md:w-80 lg:w-96`}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h1 className="text-xl font-bold text-slate-900">Messages</h1>
            <Link href="/messages/new" className="rounded-full bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">+ New</Link>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <ChannelList channels={channels} activeId={activeId} canCreate={canCreate} />
            {!inConv && <div className="md:hidden">{children}</div>}
          </div>
        </aside>
        <section className={`${inConv ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col bg-slate-50`}>{children}</section>
      </div>
    </ShellCtx.Provider>
  );
}

function ChannelList({ channels, activeId, canCreate }: { channels: ChatSummary[]; activeId?: string; canCreate: boolean }) {
  const groups = [
    { label: "Channels", rows: channels.filter((c) => c.kind === "channel").sort((a, b) => (b.unread ? 1 : 0) - (a.unread ? 1 : 0) || a.title.localeCompare(b.title)) },
    { label: "Direct messages", rows: channels.filter((c) => c.kind === "dm") },
  ];
  return (
    <div className="pb-2">
      {groups.map((g) => (
        <div key={g.label}>
          <div className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">{g.label}</div>
          {!g.rows.length && (
            <Link href="/messages/new" className="block px-4 py-2 text-sm text-violet-700">
              {g.label === "Channels" ? (canCreate ? "+ Start a channel" : "You haven't been added to a channel yet") : "+ Message someone"}
            </Link>
          )}
          {g.rows.map((c) => (
            <Link key={c.id} href={`/messages/${c.id}`} aria-current={c.id === activeId ? "page" : undefined}
              className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 aria-[current=page]:bg-violet-50">
              <Avatar id={c.id} name={c.title} size={40} channel={c.kind === "channel"} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className={`truncate ${c.unread && !c.muted ? "font-bold text-slate-900" : "font-medium text-slate-800"}`}>
                    {c.title}{c.visibility === "private" && c.kind === "channel" && <span className="ml-1 text-xs" title="Private">🔒</span>}
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-slate-400">{shortTime(c.lastAt)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`truncate text-sm ${c.unread && !c.muted ? "text-slate-800" : "text-slate-500"}`}>{c.lastBy && c.kind === "channel" ? `${c.lastBy}: ` : c.lastBy === "You" ? "You: " : ""}{c.preview}</span>
                  {c.muted && <span className="ml-auto shrink-0 text-xs" title="Muted">🔕</span>}
                  {c.unread > 0 && <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-white ${c.muted ? "bg-slate-400" : "bg-violet-600"}`}>{c.unread > 99 ? "99+" : c.unread}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
