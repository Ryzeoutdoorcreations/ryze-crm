"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { listOutbox, OUTBOX_EVENT, removeOutbox, setOutboxUser, type OutboxItem } from "@/lib/offline/outbox";
import { flushOutbox, retryItem } from "@/lib/offline/sync";

const WARM_EVERY = 20 * 60_000;
const time = (ms: number) => new Date(ms).toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", hour: "numeric", minute: "2-digit" });

/** What's waiting in the outbox; updates whenever something is saved or sent. */
export function useOutbox() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => listOutbox().then((x) => live && setItems(x));
    load();
    window.addEventListener(OUTBOX_EVENT, load);
    return () => { live = false; window.removeEventListener(OUTBOX_EVENT, load); };
  }, []);
  return items;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const set = () => setOnline(navigator.onLine !== false);
    set();
    window.addEventListener("online", set); window.addEventListener("offline", set);
    return () => { window.removeEventListener("online", set); window.removeEventListener("offline", set); };
  }, []);
  return online;
}

const sw = () => (typeof navigator !== "undefined" && "serviceWorker" in navigator ? navigator.serviceWorker : null);

/** Ask the service worker something and wait (briefly) for its answer. */
function askWorker<T>(msg: Record<string, unknown>, answer: string, ms = 3000): Promise<T | null> {
  const w = sw();
  const target = w?.controller;
  if (!w || !target) return Promise.resolve(null);
  return new Promise((res) => {
    const done = (v: T | null) => { w.removeEventListener("message", on); clearTimeout(t); res(v); };
    const on = (e: MessageEvent) => { if (e.data?.type === answer) done(e.data as T); };
    const t = setTimeout(() => done(null), ms);
    w.addEventListener("message", on);
    target.postMessage(msg);
  });
}

/** Signing out: forget the saved screens on this phone. */
export async function clearOfflineCopies() {
  await askWorker({ type: "clear" }, "cleared", 1500);
  try { localStorage.removeItem("ryze-offline-warm"); } catch { /* private mode */ }
}

/**
 * Lives on every screen (app layout): keeps today's screens saved on the phone, sends waiting saves when there's
 * signal, and shows the "No signal" bar and toasts. The "Waiting to upload (N)" button is OfflineBadge in the top bar.
 */
export function OfflineStatus({ userId }: { userId: string }) {
  setOutboxUser(userId);
  const router = useRouter();
  const online = useOnline();
  const items = useOutbox();
  const [savedCopy, setSavedCopy] = useState(0);
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "wait" | "bad" } | null>(null);
  const waiting = items.filter((i) => !i.failed).length;

  const flush = useCallback(async () => {
    const r = await flushOutbox();
    if (r.sent) { setToast({ text: `Uploaded ${r.sent} save${r.sent === 1 ? "" : "s"} from when you had no signal ✓`, tone: "ok" }); router.refresh(); }
    else if (r.signIn) setToast({ text: "Sign in again to upload what's waiting on this phone.", tone: "bad" });
  }, [router]);

  // Service worker: register it, and ask whether this screen is a saved copy (opened with no signal).
  useEffect(() => {
    const w = sw();
    if (!w) return;
    w.register("/sw.js", { scope: "/" }).then((reg) => reg.update().catch(() => {})).catch(() => {});
    askWorker<{ savedAt: number }>({ type: "served-from" }, "served-from").then((r) => r?.savedAt && setSavedCopy(r.savedAt));
  }, []);

  // Keep today's screens saved (every 20 minutes or so, a few seconds after a screen opens).
  useEffect(() => {
    if (!online) return;
    const t = setTimeout(async () => {
      const w = sw();
      if (!w || document.visibilityState !== "visible") return;
      const reg = await w.ready;
      let last = 0;
      try { last = JSON.parse(localStorage.getItem("ryze-offline-warm") ?? "{}")[userId] ?? 0; } catch { /* private mode */ }
      if (Date.now() - last < WARM_EVERY || !reg.active) return;
      try {
        const r = await fetch("/api/offline/pages", { cache: "no-store" });
        if (!r.ok) return;
        const { pages } = await r.json();
        reg.active.postMessage({ type: "precache", pages });
        try { localStorage.setItem("ryze-offline-warm", JSON.stringify({ [userId]: Date.now() })); } catch { /* private mode */ }
      } catch { /* no signal: next time */ }
    }, 4000);
    return () => clearTimeout(t);
  }, [online, userId]);

  // Send what's waiting: now, when the signal comes back, when the app comes back to the front, and every 30 s.
  useEffect(() => {
    if (!online) return;
    void flush();
    const vis = () => document.visibilityState === "visible" && void flush();
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [online, flush]);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => { if (navigator.onLine !== false) void flush(); }, 30_000);
    return () => clearInterval(t);
  }, [waiting, flush]);
  useEffect(() => { if (online && savedCopy) router.refresh(); }, [online, savedCopy, router]);

  // "Saved on this phone" when something goes into the outbox.
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent).detail?.queued) setToast({ text: "No signal. Saved on this phone; it uploads on its own when you have signal.", tone: "wait" });
    };
    window.addEventListener(OUTBOX_EVENT, on);
    return () => window.removeEventListener(OUTBOX_EVENT, on);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.tone === "ok" ? 3500 : 5000); return () => clearTimeout(t); }, [toast]);

  return (
    <>
      {(!online || savedCopy > 0) && (
        <div role="status" className="sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-20 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span className="font-semibold">{online ? "Saved copy" : "📵 No signal"}</span>
          <span className="min-w-0 flex-1">{!online
            ? <>Keep working. Saves wait on this phone<span className="hidden sm:inline"> (notes, photos, drawings, appointment updates)</span> and upload when you&apos;re back.</>
            : `From ${time(savedCopy)}. Updates when the signal is stronger.`}</span>
          {!online && <a href="/offline.html" className="font-medium text-violet-700 underline">Saved screens</a>}
        </div>
      )}
      {toast && typeof document !== "undefined" && createPortal(
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[130] flex justify-center px-4">
          <p className={`pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.tone === "ok" ? "bg-green-700" : toast.tone === "bad" ? "bg-red-700" : "bg-slate-900"}`}
            onClick={() => setToast(null)}>{toast.text}</p>
        </div>, document.body)}
    </>
  );
}

/** Top bar button: "Waiting to upload (N)". Tap for the list, "Upload now", and anything the server turned down. */
export function OfflineBadge() {
  const items = useOutbox();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const failed = items.filter((i) => i.failed).length;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!items.length) setOpen(false); }, [items.length]);
  if (!items.length) return null;

  const now = async () => { setBusy(true); await flushOutbox(); setBusy(false); };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Waiting to upload (${items.length})`}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${failed ? "bg-red-600 text-white" : "bg-amber-400 text-slate-900"}`}>
        <span aria-hidden>{failed ? "⚠" : "⬆"}</span>
        <span className="hidden sm:inline">Waiting to upload ({items.length})</span><span className="sm:hidden">{items.length}</span>
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[125]" role="dialog" aria-modal="true" aria-label="Waiting to upload">
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/50" />
          <div ref={sheet} className="absolute inset-x-0 bottom-0 mx-auto max-h-[85vh] max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-900 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-lg font-semibold">Waiting to upload ({items.length})</h2>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="ml-auto grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm text-slate-600">✕</button>
            </div>
            <p className="mb-3 text-sm text-slate-600">{online
              ? "These were saved on this phone while there was no signal. They upload on their own; tap Upload now to send them straight away."
              : "No signal right now. These are safe on this phone and upload on their own when you have signal. Keep the app open or open it again later."}</p>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {items.map((i) => (
                <li key={i.id} className="px-3 py-2.5 text-sm">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{i.label}</p>
                      <p className="text-xs text-slate-500">Saved {time(i.createdAt)}</p>
                      {i.failed && <p className="mt-0.5 text-xs text-red-700">Didn&apos;t upload: {i.failed}</p>}
                    </div>
                    {i.failed && (
                      <div className="flex shrink-0 gap-1.5">
                        <button type="button" onClick={() => retryItem(i)} className="rounded-full border border-slate-300 px-3 py-1 text-xs">Try again</button>
                        {confirm === i.id
                          ? <button type="button" onClick={() => { void removeOutbox(i.id); setConfirm(null); }} className="rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white">Delete it</button>
                          : <button type="button" onClick={() => setConfirm(i.id)} className="rounded-full border border-slate-300 px-3 py-1 text-xs text-red-700">Remove</button>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" onClick={now} disabled={busy || !online}
              className="mt-3 w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-50">
              {busy ? "Uploading…" : online ? "Upload now" : "Waiting for signal"}</button>
          </div>
        </div>, document.body)}
    </>
  );
}
