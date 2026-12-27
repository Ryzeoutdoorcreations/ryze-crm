"use client";
/**
 * "Realistic" in View in 3D (David 2026-12-26): one tap turns the finished design into two photo-like pictures, a 3D view and a
 * top view. They are for the customer to picture the yard, so they come clean; only the top view can show the drawing's own
 * measurements, when the rep turns them on (David 2026-12-26: no labels or measurements on the 3D view). The AI paints over a picture of the rep's
 * 3D model in the background, so the rep can close this and come back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { makeRealistic } from "@/app/(app)/drawings/actions";
import { sharePicture, touchDevice } from "@/components/save-drawing-buttons";
import { inApp } from "@/lib/native-app";
import { RENDER_VIEWS, type RenderLook, type RenderRow, type RenderView } from "@/lib/realistic";
import { drawLabels } from "./realistic-shot";
import type { YardShot } from "./yard-3d";

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("picture")); i.src = src; });

export function RealisticPanel({ drawing, canMake, designKey, shots, onClose }: {
  drawing: { id: string; name: string }; canMake: boolean; designKey: string; shots: (mine: boolean) => YardShot[]; onClose: () => void;
}) {
  const [rows, setRows] = useState<RenderRow[] | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  const [view, setView] = useState<RenderView>("3d");
  const [look, setLook] = useState<RenderLook>("day");
  const [mine, setMine] = useState(false);
  const [sizes, setSizes] = useState(false);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [hold, setHold] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState<{ id: string; file: File } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/drawings/${drawing.id}/renders`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { renders: RenderRow[]; blocked: string | null };
      setRows(j.renders); setBlocked(j.blocked);
    } catch { setRows((x) => x ?? []); setMsg("Couldn't reach RyzeOS. Check the signal."); }
  }, [drawing.id]);
  useEffect(() => { void load(); }, [load]);

  const sets = useMemo(() => [...new Set((rows ?? []).map((r) => r.setId))], [rows]);
  const current = setId && sets.includes(setId) ? setId : sets[0] ?? null;
  const inSet = (rows ?? []).filter((r) => r.setId === current), row = inSet.find((r) => r.view === view) ?? null;
  const working = (rows ?? []).some((r) => r.status === "working");
  useEffect(() => { if (!working) return; const t = setInterval(() => void load(), 4000); return () => clearInterval(t); }, [working, load]);

  // the picture (with measurements on the top view when asked), drawn as one so Save gives exactly what's on screen
  const doneId = row?.status === "done" ? row.id : null, labels = row?.labels, showSizes = sizes && view === "top";
  useEffect(() => {
    let live = true;
    setReady(null);
    if (!doneId) return;
    void (async () => {
      try {
        const img = await loadImg(`/drawings/${drawing.id}/renders/${doneId}`), c = canvas.current;
        if (!live || !c) return;
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext("2d")!; g.drawImage(img, 0, 0);
        if (showSizes) drawLabels(g, c.width, c.height, labels ?? [], window.innerWidth < 640 ? 1.5 : 1);
        const n = Math.round(c.width / 95), note = "Concept picture. Final look may vary.";
        g.font = `500 ${n}px system-ui, sans-serif`; g.textAlign = "right"; g.textBaseline = "alphabetic"; g.lineWidth = n / 4; g.strokeStyle = "rgba(0,0,0,.6)"; g.fillStyle = "rgba(255,255,255,.95)";
        g.strokeText(note, c.width - n, c.height - n); g.fillText(note, c.width - n, c.height - n);
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
        if (live && blob) setReady({ id: doneId, file: new File([blob], `${drawing.name.replace(/[^\w' -]+/g, "").trim() || "Yard"} ${view === "top" ? "top view" : "3D view"}.jpg`, { type: "image/jpeg" }) });
      } catch { if (live) setMsg("Couldn't open that picture. Close this and try again."); }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneId, showSizes, drawing.id, drawing.name, view]);

  const make = async () => {
    setBusy(true); setMsg("");
    try {
      const pictures = shots(mine);
      if (!pictures.length) { setMsg("The 3D view isn't ready yet. Try again in a second."); return; }
      const r = await makeRealistic(drawing.id, { look, designKey, pictures });
      if (!r.ok) { setMsg(r.error); return; }
      setSetId(null); setAgain(false); await load();
    } catch { setMsg("Couldn't start. Check the signal and try again."); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!ready) return;
    if ((inApp() || touchDevice()) && await sharePicture(ready.file)) return;
    const url = URL.createObjectURL(ready.file);
    if (inApp() || touchDevice()) { setHold(url); return; }
    const a = document.createElement("a"); a.href = url; a.download = ready.file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const btn = "min-h-11 whitespace-nowrap rounded-xl px-4 text-sm font-semibold active:scale-[.98] disabled:opacity-50";
  const seg = (on: boolean) => `min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${on ? "bg-white text-slate-900 shadow" : "text-slate-600"}`;
  const stale = !!row?.designKey && row.designKey !== designKey;
  const setup = rows !== null && canMake && (!sets.length || again);
  return (
    <div className="fixed inset-0 z-[1250] flex flex-col bg-slate-100 text-slate-800" role="dialog" aria-label="Realistic pictures" data-testid="realistic">
      <header className="flex items-center gap-2 bg-white px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shadow-sm sm:px-3">
        <button onClick={again && sets.length ? () => setAgain(false) : onClose} className="rounded-xl px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50">‹ {again && sets.length ? "Pictures" : "3D"}</button>
        <h2 className="min-w-0 flex-1 truncate text-center text-base font-bold text-slate-900">Realistic pictures</h2>
        <span className="w-14" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-5xl space-y-3">
          {msg && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{msg}</p>}
          {rows === null && <p className="py-16 text-center text-slate-500">Loading…</p>}
          {rows !== null && !sets.length && !canMake && <p className="py-16 text-center text-slate-500">No realistic pictures of this design yet.</p>}

          {setup && (
            <section className="mx-auto max-w-lg space-y-4 rounded-2xl bg-white p-5 shadow-sm">
              <div><h3 className="text-lg font-bold text-slate-900">See it like it&apos;s already built</h3>
                <p className="mt-1 text-sm text-slate-600">Makes a 3D view and a top view that look like photos, so the customer can picture it. Takes about a minute or two.</p></div>
              <div><p className="mb-1 text-sm font-semibold text-slate-900">Time of day</p>
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([["day", "☀️ Day"], ["evening", "🌙 Evening"]] as const).map(([k, l]) => <button key={k} onClick={() => setLook(k)} aria-pressed={look === k} className={seg(look === k)}>{l}</button>)}</div></div>
              <div><p className="mb-1 text-sm font-semibold text-slate-900">3D view from</p>
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([[false, "Back of the yard"], [true, "My 3D angle"]] as const).map(([k, l]) => <button key={l} onClick={() => setMine(k)} aria-pressed={mine === k} className={seg(mine === k)}>{l}</button>)}</div>
                {mine && <p className="mt-1 text-xs text-slate-500">Uses the angle you left the 3D view at. Go back to turn it first.</p>}</div>
              {blocked && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="realistic-blocked">{blocked}</p>}
              <button onClick={make} disabled={busy || !!blocked || working} className={`${btn} w-full bg-violet-700 text-white`} data-testid="realistic-make">{busy ? "Starting…" : working ? "Pictures are being made…" : "✨ Make the pictures"}</button>
            </section>)}

          {!setup && current && (<>
            <div className="mx-auto flex max-w-md gap-1 rounded-xl bg-slate-200 p-1">{RENDER_VIEWS.map((v) => <button key={v.key} onClick={() => setView(v.key)} aria-pressed={view === v.key} className={seg(view === v.key)} data-testid={`realistic-${v.key}`}>{v.label}</button>)}</div>
            {stale && <p className="rounded-xl bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">The design changed after this picture was made.{canMake ? " Make new ones before you show it." : ""}</p>}
            <div className="relative mx-auto overflow-hidden rounded-2xl bg-slate-200 shadow" style={{ aspectRatio: "3 / 2", maxWidth: "calc((100dvh - 15rem) * 1.5)" }}>
              {row?.status === "done" && <canvas ref={canvas} key={row.id} className="block h-full w-full object-contain" role="img" aria-label={view === "top" ? "Realistic top view" : "Realistic 3D view"} data-testid="realistic-picture" data-ready={ready?.id === row.id} />}
              {row?.status === "working" && <div className="absolute inset-0 grid place-items-center p-6 text-center"><div><span className="mx-auto mb-3 block h-9 w-9 animate-spin rounded-full border-4 border-violet-200 border-t-violet-700" /><p className="font-semibold text-slate-900">Making the {view === "top" ? "top view" : "3D view"}…</p><p className="mt-1 text-sm text-slate-600">You can close this and come back.</p></div></div>}
              {row?.status === "failed" && <div className="absolute inset-0 grid place-items-center p-6 text-center"><div><p className="font-semibold text-slate-900">This picture didn&apos;t work.</p><p className="mt-1 text-sm text-slate-600">{row.error}</p></div></div>}
              {!row && <p className="absolute inset-0 grid place-items-center text-slate-500">Not in this set.</p>}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {view === "top" && <button onClick={() => setSizes(!sizes)} aria-pressed={sizes} className={`${btn} border border-slate-300 bg-white`} data-testid="realistic-sizes">📏 Measurements {sizes ? "on" : "off"}</button>}
              <button onClick={save} disabled={!ready} className={`${btn} bg-violet-700 text-white`} data-testid="realistic-save">⬇ Save picture</button>
              {canMake && <button onClick={() => { setMsg(""); setAgain(true); }} disabled={working} className={`${btn} border border-slate-300 bg-white`} data-testid="realistic-again">↻ Make new ones</button>}
            </div>
            {sets.length > 1 && <div className="flex flex-wrap justify-center gap-1.5">{sets.map((id) => {
              const r = (rows ?? []).find((x) => x.setId === id)!;
              return <button key={id} onClick={() => setSetId(id)} aria-pressed={id === current} className={`min-h-10 rounded-full px-3 text-xs font-semibold ${id === current ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"}`}>{r.look === "evening" ? "🌙" : "☀️"} {new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</button>;
            })}</div>}
            <p className="mx-auto max-w-xl text-center text-xs text-slate-500">AI made this from your design to show the feel of it. Check it against the 3D view before you show the customer.{showSizes ? " The measurements come from your drawing." : ""}</p>
          </>)}
        </div>
      </div>
      {hold && (
        <div className="fixed inset-0 z-[1300] flex flex-col bg-black p-3 pt-[max(0.75rem,env(safe-area-inset-top))]" role="dialog" aria-label="Save the picture">
          <div className="flex items-center gap-3 pb-3 text-white"><p className="flex-1 text-sm">Press and hold the picture, then save or share it.</p>
            <button onClick={() => { URL.revokeObjectURL(hold); setHold(null); }} className="rounded-lg bg-white/15 px-4 py-2 text-sm font-semibold">Done</button></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={hold} alt="Realistic picture" className="min-h-0 flex-1 object-contain" />
        </div>)}
    </div>
  );
}
