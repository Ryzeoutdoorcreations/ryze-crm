"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { customerTexts, sendTextAction, type TextRow } from "@/app/(app)/texts/actions";

const PHX = "America/Phoenix";
const when = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const day = (x: Date) => x.toLocaleDateString("en-US", { timeZone: PHX });
  const time = d.toLocaleTimeString("en-US", { timeZone: PHX, hour: "numeric", minute: "2-digit" });
  if (day(d) === day(now)) return time;
  return `${d.toLocaleDateString("en-US", { timeZone: PHX, month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })}, ${time}`;
};
const STATUS: Record<string, string> = { delivered: "Delivered", read: "Delivered", sent: "Sent", pending: "Sending", failed: "Failed", undelivered: "Not delivered" };

/**
 * A customer's texts like the Messages app: theirs on the left, Ryze's on the right, with a reply box and ready-made messages.
 * Checks GoHighLevel when it opens, then looks for new texts every 15 seconds while the screen is showing.
 */
export function TextConversation({ customerId, initial, optOut: optOut0, canSend, ready, templates = [], tall }: {
  customerId: string; initial: TextRow[]; optOut: boolean; canSend: boolean; ready: boolean; templates?: [string, string][]; tall?: boolean }) {
  const [rows, setRows] = useState(initial);
  const [optOut, setOptOut] = useState(optOut0);
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  useEffect(() => {
    let alive = true;
    const load = async (sync: boolean) => {
      if (document.hidden && !sync) return;
      try { const r = await customerTexts(customerId, sync); if (alive) { setRows(r.rows); setOptOut(r.optOut); } } catch {}
    };
    void load(true);
    const t = setInterval(() => load(false), 15_000);
    const vis = () => !document.hidden && load(false);
    document.addEventListener("visibilitychange", vis);
    return () => { alive = false; clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [customerId]);

  useEffect(() => { const el = box.current; if (el && atBottom.current) el.scrollTop = el.scrollHeight; }, [rows]);

  const send = () => start(async () => {
    setErr(null);
    const r = await sendTextAction(customerId, body);
    if (r.error) { setErr(r.error); return; }
    atBottom.current = true;
    setBody("");
    if (r.row) setRows((x) => [...x, r.row!]);
  });

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
        className={`space-y-2 overflow-y-auto bg-slate-50 px-3 py-3 ${tall ? "h-[calc(100dvh-19rem)] min-h-64" : "max-h-96 min-h-24"}`}>
        {!rows.length && <p className="py-6 text-center text-sm text-slate-500">No texts yet.{ready ? "" : " Texting turns on once GoHighLevel is connected (Settings → Integrations)."}</p>}
        {rows.map((m, i) => {
          const mine = m.direction === "out";
          const gap = i === 0 || new Date(m.at).getTime() - new Date(rows[i - 1].at).getTime() > 30 * 60_000;
          return (
            <div key={m.id}>
              {gap && <p className="my-2 text-center text-[11px] text-slate-400">{when(m.at)}</p>}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-[15px] leading-snug ${mine ? "rounded-br-md bg-violet-600 text-white" : "rounded-bl-md bg-white text-slate-900 ring-1 ring-slate-200"}`}>
                  {m.media.map((u) => /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(u) || u.includes("image")
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Picture they sent" className="mb-1 max-h-60 rounded-lg" /></a>
                    : <a key={u} href={u} target="_blank" rel="noreferrer" className="mb-1 block underline">Attachment</a>)}
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                </div>
              </div>
              {mine && <p className={`mt-0.5 text-right text-[11px] ${m.status === "failed" || m.status === "undelivered" ? "text-red-600" : "text-slate-400"}`}>
                {[m.by ?? "Sent from GoHighLevel", STATUS[m.status ?? ""] ?? m.status].filter(Boolean).join(" · ")}{m.error ? `: ${m.error}` : ""}</p>}
              {!mine && m.status === "portal" && <p className="mt-0.5 text-[11px] text-slate-400">Sent from their customer portal · your reply goes by text</p>}
            </div>
          );
        })}
      </div>
      {canSend && (
        <div className="space-y-2 border-t border-slate-200 p-2">
          {optOut && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">They texted STOP, so texts to them are blocked until they text START.</p>}
          {!ready && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Texting turns on once GoHighLevel is connected (Settings → Integrations).</p>}
          {templates.length > 0 && <div className="flex gap-1 overflow-x-auto pb-0.5">{templates.map(([label, text]) => (
            <button key={label} type="button" onClick={() => setBody(text)} className="shrink-0 rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:border-violet-400">{label}</button>))}</div>}
          <div className="flex items-end gap-2">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(5, Math.max(1, body.split("\n").length))} maxLength={1000}
              placeholder="Text message" className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-300 px-3 py-2 text-base" />
            <button type="button" onClick={send} disabled={!body.trim() || sending || !ready || optOut}
              className="h-10 shrink-0 rounded-full bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-40">{sending ? "Sending…" : "Send"}</button>
          </div>
          {err && <p className="px-1 text-sm text-red-700">{err}</p>}
        </div>
      )}
    </div>
  );
}
