"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMsg, ChatSummary } from "@/lib/chat";
import { getJson } from "./util";
import { MessagesSidebar, useView } from "./messages-home";

type Watcher = { channelId: string; after: () => string | null; looking: () => boolean; onMessages: (m: ChatMsg[], now: string) => void; onGone: () => void };
type Ctx = { watch: (w: Watcher) => () => void; pollNow: () => void; channels: ChatSummary[]; setStarred: (id: string, starred: boolean) => Promise<void> };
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
  const [view, setView] = useView();
  // Bumped when new messages arrive, so the Activity tab reloads.
  const [activityTick, setActivityTick] = useState(0);
  const watcher = useRef<Watcher | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const lastActivity = useRef(Date.now());
  const lastTop = useRef("");
  const activeId = path.match(/^\/messages\/([^/]+)/)?.[1];
  const inConv = !!activeId;
  const inConvRef = useRef(inConv);
  const fitRef = useRef<() => void>(() => {});
  const lastBox = useRef("");
  useEffect(() => { inConvRef.current = inConv; fitRef.current(); }, [inConv]);

  // The list is only replaced when something in it changed: the live check runs every 2 s, and redrawing the whole
  // Messages screen each time made scrolling and typing stutter on phones (smooth Messages pass, 2026-12-10).
  const lastList = useRef("");
  const putChannels = useCallback((list: ChatSummary[]) => {
    const key = JSON.stringify(list);
    if (key === lastList.current) return;
    lastList.current = key;
    setChannels(list);
  }, []);
  useEffect(() => { putChannels(initial); }, [initial, putChannels]);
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
        if (top !== lastTop.current) { if (lastTop.current) { lastActivity.current = Date.now(); setActivityTick((n) => n + 1); } lastTop.current = top; }
        putChannels(r.channels);
        announceUnread(r.total);
        if (w && w === watcher.current && r.messages) w.onMessages(r.messages, r.now);
      } catch (e) {
        if ((e as { status?: number }).status === 404 && w) w.onGone();
        if ((e as Error).message === "Please sign in again.") { router.push("/login"); return; }
      } finally { busy.current = false; }
    }
    // Check often while people are chatting, and ease off when it's quiet (saves phone battery and server time). After
    // 10 quiet minutes it checks every 15-20 s: Messages replaces Slack, so many people leave it open all day, and each
    // check is a request the server pays for (launch check, 2026-12-07). Sending, focusing the app or a new message
    // brings it straight back to every 2 s.
    const quiet = Date.now() - lastActivity.current;
    const every = watcher.current ? (quiet < 120_000 ? 2000 : quiet < 600_000 ? 4000 : 15_000) : (quiet < 120_000 ? 4000 : quiet < 600_000 ? 10_000 : 20_000);
    timer.current = setTimeout(poll, every);
  }, [router, putChannels]);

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
      const next: [boolean, React.CSSProperties] = vv && (keyboard || typing) ? [true, { top: vv.offsetTop, height: vv.height, paddingTop: vv.offsetTop ? 0 : safeTop }]
        : phoneChat ? [true, { top: 0, bottom: 0, paddingTop: safeTop, paddingBottom: safeBottom }]
        : [false, { top, bottom }];
      // iOS sends these on every frame while the keyboard slides or the page scrolls: only redraw when the size really changed.
      const key = JSON.stringify(next);
      if (key === lastBox.current) return;
      lastBox.current = key;
      setFull(next[0]); setBox(next[1]);
    };
    fitRef.current = fit;
    fit();
    const late = () => setTimeout(fit, 60);
    vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit); window.addEventListener("resize", fit);
    document.addEventListener("focusin", late); document.addEventListener("focusout", late);
    return () => { vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit); window.removeEventListener("resize", fit);
      document.removeEventListener("focusin", late); document.removeEventListener("focusout", late); };
  }, []);

  const setStarred = useCallback(async (id: string, starred: boolean) => {
    setChannels((cur) => cur.map((c) => (c.id === id ? { ...c, starred } : c)));
    lastList.current = "";
    try { await getJson("/api/messages/star", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelId: id, starred }) }); }
    catch { setChannels((cur) => cur.map((c) => (c.id === id ? { ...c, starred: !starred } : c))); }
  }, []);
  const readAll = useCallback(async () => {
    await getJson("/api/messages/read-all", { method: "POST" });
    setChannels((cur) => cur.map((c) => ({ ...c, unread: 0, mentions: 0 })));
    lastList.current = "";
    announceUnread(0);
  }, []);

  // Keep this device's notifications working (re-registers quietly if they were turned on before).
  useEffect(() => { void import("./push-toggle").then((m) => m.refreshPush()); }, []);

  const pollNow = useCallback(() => { lastActivity.current = Date.now(); void poll(); }, [poll]);
  const ctx = useMemo(() => ({ watch, pollNow, channels, setStarred }), [watch, pollNow, channels, setStarred]);

  return (
    <ShellCtx.Provider value={ctx}>
      <div className={`fixed inset-x-0 flex bg-white ${full ? "z-50" : "z-20"}`} style={box}>
        <aside className={`${inConv ? "hidden md:flex" : "flex"} w-full flex-col border-r border-slate-200 bg-white md:w-80 lg:w-96`}>
          <MessagesSidebar channels={channels} activeId={activeId} canCreate={canCreate} view={view} setView={setView} onReadAll={readAll} onActivity={activityTick}>
            {!inConv && <div className="md:hidden">{children}</div>}
          </MessagesSidebar>
        </aside>
        <section className={`${inConv ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col bg-slate-50`}>{children}</section>
      </div>
    </ShellCtx.Provider>
  );
}
