"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { thumbOf } from "@/components/job-photo-upload";

type Pt = { x: number; y: number };
type Mark =
  | { kind: "pen"; color: string; pts: Pt[] }
  | { kind: "arrow" | "circle" | "box"; color: string; a: Pt; b: Pt }
  | { kind: "text"; color: string; a: Pt; text: string };
const COLORS = ["#ef4444", "#facc15", "#ffffff", "#3b82f6", "#22c55e"];
const TOOLS = [["pen", "✏️ Draw"], ["arrow", "↗ Arrow"], ["circle", "◯ Circle"], ["box", "▭ Box"], ["text", "T Text"]] as const;

/** Draw arrows, circles, boxes, lines and notes on a photo, then save it (the clean photo is kept too). */
export function MarkupEditor({ photoId, src, onClose }: { photoId: string; src: string; onClose: (saved: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>("arrow");
  const [color, setColor] = useState(COLORS[0]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [textAt, setTextAt] = useState<Pt | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    const i = new Image();
    i.onload = () => { img.current = i; const c = canvas.current!; c.width = i.naturalWidth; c.height = i.naturalHeight; setLoaded(true); };
    i.onerror = () => setError("Couldn't load the photo.");
    i.src = src;
  }, [src]);

  // Redraw
  useEffect(() => {
    const c = canvas.current, i = img.current;
    if (!c || !i) return;
    const g = c.getContext("2d")!;
    g.drawImage(i, 0, 0);
    const w = Math.max(4, Math.round(Math.max(c.width, c.height) / 220));
    for (const m of draft ? [...marks, draft] : marks) {
      g.strokeStyle = m.color; g.fillStyle = m.color; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round";
      g.shadowColor = "rgba(0,0,0,0.55)"; g.shadowBlur = w;
      if (m.kind === "pen") { g.beginPath(); m.pts.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); }
      else if (m.kind === "box") g.strokeRect(m.a.x, m.a.y, m.b.x - m.a.x, m.b.y - m.a.y);
      else if (m.kind === "circle") { g.beginPath(); g.ellipse((m.a.x + m.b.x) / 2, (m.a.y + m.b.y) / 2, Math.abs(m.b.x - m.a.x) / 2, Math.abs(m.b.y - m.a.y) / 2, 0, 0, Math.PI * 2); g.stroke(); }
      else if (m.kind === "arrow") {
        const ang = Math.atan2(m.b.y - m.a.y, m.b.x - m.a.x), head = w * 5;
        g.beginPath(); g.moveTo(m.a.x, m.a.y); g.lineTo(m.b.x, m.b.y); g.stroke();
        g.beginPath(); g.moveTo(m.b.x, m.b.y);
        g.lineTo(m.b.x - head * Math.cos(ang - 0.45), m.b.y - head * Math.sin(ang - 0.45));
        g.lineTo(m.b.x - head * Math.cos(ang + 0.45), m.b.y - head * Math.sin(ang + 0.45)); g.closePath(); g.fill();
      } else if (m.kind === "text") {
        const size = w * 7;
        g.font = `bold ${size}px system-ui, sans-serif`; g.textBaseline = "top";
        const tw = g.measureText(m.text).width;
        g.shadowBlur = 0; g.fillStyle = "rgba(0,0,0,0.6)"; g.fillRect(m.a.x - w, m.a.y - w, tw + w * 2, size + w * 2);
        g.fillStyle = m.color; g.fillText(m.text, m.a.x, m.a.y);
      }
      g.shadowBlur = 0;
    }
  }, [marks, draft, loaded]);

  const at = (e: React.PointerEvent): Pt => {
    const c = canvas.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    const p = at(e);
    if (tool === "text") { setTextAt(p); setText(""); return; }
    (e.target as Element).setPointerCapture(e.pointerId);
    setDraft(tool === "pen" ? { kind: "pen", color, pts: [p] } : { kind: tool, color, a: p, b: p });
  };
  const move = (e: React.PointerEvent) => {
    if (!draft) return;
    const p = at(e);
    setDraft(draft.kind === "pen" ? { ...draft, pts: [...draft.pts, p] } : draft.kind === "text" ? draft : { ...draft, b: p });
  };
  const up = () => { if (draft) setMarks((m) => [...m, draft]); setDraft(null); };

  const save = async () => {
    const c = canvas.current!;
    setSaving(true); setError("");
    // Keep it under the upload limit: shrink very large photos.
    let out: HTMLCanvasElement = c;
    const scale = Math.min(1, 2000 / Math.max(c.width, c.height));
    if (scale < 1) { out = document.createElement("canvas"); out.width = Math.round(c.width * scale); out.height = Math.round(c.height * scale); out.getContext("2d")!.drawImage(c, 0, 0, out.width, out.height); }
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", 0.85));
    const th = await thumbOf(out);
    if (!blob) { setSaving(false); setError("Couldn't save."); return; }
    const fd = new FormData();
    fd.set("image", new File([blob], "markup.jpg", { type: "image/jpeg" }));
    if (th) fd.set("thumb", new File([th], "thumb.jpg", { type: "image/jpeg" }));
    const r = await fetch(`/api/photos/${photoId}/markup`, { method: "POST", body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: "Check your signal and try again." };
    setSaving(false);
    if (!r?.ok) { setError(j.error ?? "Couldn't save."); return; }
    onClose(true);
  };

  return createPortal(
    <div className="fixed inset-0 z-[130] flex flex-col bg-slate-950 text-white" role="dialog" aria-modal="true" aria-label="Mark up photo">
      <div className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={() => onClose(false)} className="rounded-full bg-white/15 px-4 py-2 text-sm">Cancel</button>
        <button type="button" onClick={() => setMarks((m) => m.slice(0, -1))} disabled={!marks.length} className="rounded-full bg-white/15 px-4 py-2 text-sm disabled:opacity-40">↶ Undo</button>
        <button type="button" onClick={save} disabled={saving || !marks.length} className="ml-auto rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold disabled:opacity-40">{saving ? "Saving…" : "Save"}</button>
      </div>
      <div className="relative flex flex-1 min-h-0 items-center justify-center p-2">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="max-h-full max-w-full touch-none select-none" style={{ touchAction: "none" }} />
        {!loaded && !error && <p className="absolute text-sm text-white/70">Loading…</p>}
      </div>
      {textAt && (
        <form className="mx-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) setMarks((m) => [...m, { kind: "text", color, a: textAt, text: text.trim().slice(0, 80) }]); setTextAt(null); }}>
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Note to write on the photo" className="min-w-0 flex-1 rounded-lg px-3 py-2 text-base text-slate-900" />
          <button className="rounded-lg bg-white px-4 text-sm font-semibold text-slate-900">Add</button>
          <button type="button" onClick={() => setTextAt(null)} className="rounded-lg bg-white/15 px-3 text-sm">✕</button>
        </form>)}
      {!textAt && tool === "text" && <p className="text-center text-xs text-white/60">Tap where the note should go</p>}
      {error && <p className="mx-3 rounded-lg bg-red-600 px-3 py-1.5 text-center text-sm">{error}</p>}
      <div className="space-y-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-1.5 overflow-x-auto">{TOOLS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTool(k)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${tool === k ? "bg-white text-slate-900" : "bg-white/15"}`}>{l}</button>))}</div>
        <div className="flex gap-2">{COLORS.map((c) => (
          <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Color ${c}`} className={`h-8 w-8 rounded-full border-2 ${color === c ? "border-white scale-110" : "border-white/30"}`} style={{ background: c }} />))}</div>
      </div>
    </div>, document.body);
}
