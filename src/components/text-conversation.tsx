"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { customerTexts, draftFollowUpAction, sendTextAction, uploadTextPictureAction, type TextRow } from "@/app/(app)/texts/actions";
import { shrinkImage } from "@/components/image-shrinker";

const MAX_PICS = 5;
const OK_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
type Pic = { key: string; preview: string; url?: string; error?: string; video?: boolean };

/** Phone photos made small enough to text; HEIC and other types become JPEG. */
async function forText(file: File): Promise<File> {
  const f = await shrinkImage(file);
  if (OK_TYPES.includes(f.type) && f.size <= 1_500_000) return f;
  const bmp = await createImageBitmap(f);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.8));
  if (!blob) throw new Error("Couldn't read that picture.");
  return new File([blob], "picture.jpg", { type: "image/jpeg" });
}

const PHX = "America/Phoenix";
const when = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const day = (x: Date) => x.toLocaleDateString("en-US", { timeZone: PHX });
  const time = d.toLocaleTimeString("en-US", { timeZone: PHX, hour: "numeric", minute: "2-digit" });
  if (day(d) === day(now)) return time;
  return `${d.toLocaleDateString("en-US", { timeZone: PHX, month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) })}, ${time}`;
};
/** The ✨ Onyx draft styles (same keys as DRAFT_STYLES in src/lib/ai/follow-up-draft.ts, which is server-only). */
const DRAFT_STYLES: [string, string][] = [["friendly", "Friendly"], ["short", "Shorter"], ["objection", "Answer the objection"], ["value", "Give a reason"], ["last", "Last try"]];

const STATUS: Record<string, string> = { delivered: "Delivered", read: "Delivered", sent: "Sent", pending: "Sending", failed: "Failed", undelivered: "Not delivered" };

/**
 * A customer's texts like the Messages app: theirs on the left, Ryze's on the right, with a reply box and ready-made messages.
 * Checks GoHighLevel when it opens, then looks for new texts every 15 seconds while the screen is showing.
 */
export function TextConversation({ customerId, initial, optOut: optOut0, canSend, ready, templates = [], tall, onyx, autoDraft, story }: {
  customerId: string; initial: TextRow[]; optOut: boolean; canSend: boolean; ready: boolean; templates?: [string, string][]; tall?: boolean;
  /** Show ✨ Onyx draft (the person has Onyx on their role) */
  onyx?: boolean;
  /** Write a draft as soon as the screen opens (from a "✨ Text" button on a board, the brief or the follow-up list) */
  autoDraft?: boolean;
  /** The company story video (Settings > Customer messages) and its wording for this customer */
  story?: { url: string; text: string } | null }) {
  const [rows, setRows] = useState(initial);
  const [optOut, setOptOut] = useState(optOut0);
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const picker = useRef<HTMLInputElement>(null);
  const [pics, setPics] = useState<Pic[]>([]);
  const video = pics.some((p) => p.video);
  const addStory = () => {
    if (!story || video) return;
    if (pics.length) { setErr("The video has to go in its own text. Send or take off the pictures first."); return; }
    setErr(null);
    setPics([{ key: "story", preview: story.url, url: story.url, video: true }]);
    if (!body.trim()) setBody(story.text);
  };
  const uploading = pics.some((p) => !p.url && !p.error);
  const ready2 = pics.filter((p) => p.url);
  // ✨ Onyx draft: what Onyx wrote last (to ask for "a different one"), and whether the box holds an Onyx draft right now.
  const [drafting, setDrafting] = useState(false);
  const [lastDraft, setLastDraft] = useState<string | null>(null);
  const [fromOnyx, setFromOnyx] = useState(false);
  const draft = async (style = "friendly") => {
    if (drafting) return;
    setErr(null); setDrafting(true);
    try {
      const r = await draftFollowUpAction(customerId, style, fromOnyx ? lastDraft : null);
      if (r.error) setErr(r.error);
      else if (r.text) { setBody(r.text); setLastDraft(r.text); setFromOnyx(true); }
    } catch { setErr("Onyx couldn't write a draft right now. Check your signal and try again."); }
    finally { setDrafting(false); }
  };
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoDraft && onyx && canSend && ready && !optOut0 && !autoRan.current) { autoRan.current = true; void draft(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDraft]);

  const addPics = (files: FileList | null) => {
    if (!files?.length) return;
    setErr(null);
    const room = MAX_PICS - pics.length;
    if (files.length > room) setErr(`Up to ${MAX_PICS} pictures per text.`);
    for (const file of [...files].slice(0, Math.max(0, room))) {
      const key = `${Date.now()}-${Math.random()}`;
      setPics((x) => [...x, { key, preview: URL.createObjectURL(file) }]);
      const set = (p: Partial<Pic>) => setPics((x) => x.map((q) => (q.key === key ? { ...q, ...p } : q)));
      void (async () => {
        try {
          const fd = new FormData();
          fd.append("file", await forText(file));
          const r = await uploadTextPictureAction(customerId, fd);
          set(r.url ? { url: r.url } : { error: r.error ?? "Didn't upload" });
        } catch { set({ error: "Didn't upload. Check your signal and try again." }); }
      })();
    }
  };
  const removePic = (key: string) => setPics((x) => { const p = x.find((q) => q.key === key); if (p) URL.revokeObjectURL(p.preview); return x.filter((q) => q.key !== key); });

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
    const r = await sendTextAction(customerId, body, ready2.map((p) => p.url!), fromOnyx);
    if (r.error) { setErr(r.error); return; }
    atBottom.current = true;
    setBody(""); setFromOnyx(false); setLastDraft(null);
    pics.forEach((p) => URL.revokeObjectURL(p.preview));
    setPics([]);
    if (r.row) setRows((x) => [...x, r.row!]);
  });

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
        className={`space-y-2 overflow-y-auto bg-slate-50 px-3 py-3 ${tall ? (pics.length && (drafting || fromOnyx) ? "h-[calc(100dvh-35rem)] min-h-32" : drafting || fromOnyx ? "h-[calc(100dvh-29rem)] min-h-40" : pics.length ? "h-[calc(100dvh-25rem)] min-h-48" : "h-[calc(100dvh-19rem)] min-h-64") : "max-h-96 min-h-24"}`}>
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
                    ? <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={mine ? "Picture sent" : "Picture they sent"} className="mb-1 max-h-48 rounded-lg"
                      onLoad={() => { const el = box.current; if (el && atBottom.current) el.scrollTop = el.scrollHeight; }} /></a>
                    : /\.(mp4|mov|m4v|3gpp?)(\?|$)/i.test(u) ? <video key={u} src={u} controls playsInline preload="metadata" className="mb-1 max-h-64 rounded-lg"
                      onLoadedMetadata={() => { const el = box.current; if (el && atBottom.current) el.scrollTop = el.scrollHeight; }} />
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
          {onyx && ready && !optOut && (drafting || fromOnyx) && (
            <div className="rounded-xl border border-violet-200 bg-violet-50 px-2.5 py-2" aria-live="polite">
              <p className="text-xs font-medium text-violet-900">{drafting ? "✨ Onyx is writing a follow-up from their notes, check-in and quote…" : "✨ Drafted by Onyx. Read it over, edit anything, then tap Send."}</p>
              {!drafting && <div className="mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
                <button type="button" onClick={() => draft("friendly")} className="shrink-0 rounded-full bg-violet-700 px-2.5 py-1 text-xs font-medium text-white">↻ Another</button>
                {DRAFT_STYLES.filter(([k]) => k !== "friendly").map(([k, label]) => (
                  <button key={k} type="button" onClick={() => draft(k)} className="shrink-0 rounded-full border border-violet-300 bg-white px-2.5 py-1 text-xs text-violet-800">{label}</button>))}
                <button type="button" onClick={() => { setBody(""); setFromOnyx(false); setLastDraft(null); }} className="shrink-0 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-600">Clear</button>
              </div>}
            </div>
          )}
          {(templates.length > 0 || (story && ready && !optOut) || (onyx && ready && !optOut && !drafting && !fromOnyx)) && <div className="flex gap-1 overflow-x-auto pb-0.5">
            {onyx && ready && !optOut && !drafting && !fromOnyx && (
              <button type="button" onClick={() => draft()} className="shrink-0 rounded-full bg-gradient-to-r from-violet-700 to-fuchsia-600 px-2.5 py-1 text-xs font-semibold text-white">✨ Onyx draft</button>)}
            {story && ready && !optOut && (
              <button type="button" onClick={addStory} disabled={video} className="shrink-0 rounded-full border border-violet-300 bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800 disabled:opacity-50">🎬 Company story</button>)}
            {templates.map(([label, text]) => (
            <button key={label} type="button" onClick={() => { setBody(text); setFromOnyx(false); }} className="shrink-0 rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:border-violet-400">{label}</button>))}</div>}
          {pics.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1 pt-1">{pics.map((p) => (
            <div key={p.key} className="relative h-20 w-20 shrink-0">
              {p.video ? <video src={p.preview} muted playsInline preload="metadata" aria-label="Company story video to send" className="h-20 w-20 rounded-lg bg-slate-900 object-cover ring-1 ring-slate-200" />
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={p.preview} alt="Picture to send" className={`h-20 w-20 rounded-lg object-cover ring-1 ring-slate-200 ${p.url ? "" : "opacity-50"}`} />}
              {!p.url && !p.error && <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-slate-800">Uploading…</span>}
              {p.error && <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-red-600/90 px-1 py-0.5 text-center text-[10px] leading-tight text-white">{p.error}</span>}
              <button type="button" onClick={() => removePic(p.key)} aria-label={p.video ? "Remove video" : "Remove picture"}
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-sm leading-none text-white ring-2 ring-white">×</button>
            </div>))}</div>}
          <div className="flex items-end gap-2">
            <input ref={picker} type="file" accept="image/*" multiple data-shrunk="1" className="hidden"
              onChange={(e) => { addPics(e.target.files); e.target.value = ""; }} />
            <button type="button" onClick={() => picker.current?.click()} disabled={!ready || optOut || video || pics.length >= MAX_PICS}
              aria-label="Add a picture" title="Add a picture (camera or photo library)"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-300 text-slate-600 hover:border-violet-400 hover:text-violet-700 disabled:opacity-40">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 15-5-5L5 19" /></svg>
            </button>
            <textarea value={body} onChange={(e) => { setBody(e.target.value); if (!e.target.value.trim()) setFromOnyx(false); }} disabled={drafting} rows={Math.min(5, Math.max(fromOnyx || drafting ? 4 : video ? 3 : 1, body.split("\n").length))} maxLength={1000}
              placeholder={pics.length ? "Add a message (optional)" : "Text message"} className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-300 px-3 py-2 text-base" />
            <button type="button" onClick={send} disabled={(!body.trim() && !ready2.length) || uploading || sending || !ready || optOut}
              className="h-10 shrink-0 rounded-full bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-40">{sending ? "Sending…" : "Send"}</button>
          </div>
          {err && <p className="px-1 text-sm text-red-700">{err}</p>}
        </div>
      )}
    </div>
  );
}
