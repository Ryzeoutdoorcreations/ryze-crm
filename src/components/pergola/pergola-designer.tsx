"use client";
import dynamic from "next/dynamic";
import { ArButton } from "@/components/ar-button";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { LIMITS, NONE, POST_EDGE, SIDE_LABEL, WALL_LABEL, PREVIEW_SIZE, designChecklist, dropWords, privacySides, designPalette, ft, lightKind, postLayout, type ColorChoice, type PergolaChoices, type PergolaDesign, type Post, type Side, type Spot } from "@/lib/pergola-design";
import type { Pergola3DHandle, ViewName } from "./pergola-3d";
import { PergolaPlan } from "./pergola-plan";

const Pergola3D = dynamic(() => import("./pergola-3d").then((m) => m.Pergola3D), { ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-[#dfe9f3] text-sm text-slate-500">Loading 3D…</div> });

type SaveFn = (json: string, snapshot: string | null) => Promise<{ ok: boolean; error?: string }>;
const card = "rounded-2xl border border-slate-200 bg-white p-4 space-y-3";
const h2 = "font-semibold text-slate-900";


/** Evenly spread n spots over the footprint (rows across the width). */
function spread(n: number, W: number, D: number): Spot[] {
  if (n <= 0) return [];
  const cols = Math.max(1, Math.round(Math.sqrt((n * W) / D)));
  const rows = Math.ceil(n / cols);
  const out: Spot[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols && out.length < n; c++) out.push({ x: (c + 0.5) / cols, y: (r + 0.5) / rows });
  return out;
}

function Swatches({ list, value, onPick, label }: { list: ColorChoice[]; value: string | null; onPick: (name: string) => void; label: string }) {
  if (!list.length) return <p className="text-sm text-slate-500">No {label.toLowerCase()} set up yet. Add them in Settings, Pergola designer.</p>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {list.map((c) => {
        const on = c.name === value;
        return (
          <button key={c.name} type="button" onClick={() => onPick(c.name)} aria-pressed={on}
            className={`flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center text-xs font-medium transition active:scale-95 ${on ? "border-violet-600 ring-2 ring-violet-300 text-violet-900" : "border-slate-200 text-slate-700"}`}>
            <span className="h-8 w-8 rounded-full border border-black/10 shadow-inner" style={{ background: c.hex }} />
            <span className="leading-tight">{c.name}</span>
          </button>);
      })}
    </div>
  );
}

function Chips({ options, value, onPick }: { options: { key: string; label: string }[]; value: string | null; onPick: (k: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onPick(o.key)} aria-pressed={o.key === value}
          className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition active:scale-95 ${o.key === value ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{o.label}</button>))}
    </div>
  );
}

function Stepper({ label, value, onChange, min, max }: { label: string; value: number | null; onChange: (v: number | null) => void; min: number; max: number }) {
  const [text, setText] = useState(value?.toString() ?? "");
  useEffect(() => { setText(value?.toString() ?? ""); }, [value]);
  const bump = (by: number) => onChange(Math.min(max, Math.max(min, (value ?? (label === "Height" ? PREVIEW_SIZE.height : PREVIEW_SIZE.width)) + by)));
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label} (ft)</span>
      <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-300">
        <button type="button" onClick={() => bump(-1)} aria-label={`${label} smaller`} className="w-10 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">−</button>
        <input value={text} inputMode="decimal" placeholder="–" aria-label={`${label} in feet`}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => { const n = Number(text); onChange(text.trim() === "" || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, Math.round(n * 2) / 2))); }}
          className="w-full min-w-0 py-2.5 text-center text-base font-semibold tabular-nums outline-none" />
        <button type="button" onClick={() => bump(1)} aria-label={`${label} bigger`} className="w-10 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">+</button>
      </div>
    </div>
  );
}

/**
 * The rep's 3D pergola designer. Every change shows in 3D right away and saves itself a moment later (with a picture
 * for the proposal). "Show client" hides the controls so the client just sees the pergola.
 */
export function PergolaDesigner({ initial, choices, save, readOnly, backHref, title, doneLabel = "Save & back to quote", extra, onDone, heading }: {
  initial: PergolaDesign; choices: PergolaChoices; save: SaveFn; readOnly: boolean; backHref: string; title: string;
  doneLabel?: string;
  /** Shown at the top of the choices (e.g. "Link to a client" in the Ryze Design Tool); gets a function that saves right away. */
  extra?: (saveNow: () => Promise<void>) => React.ReactNode;
  /** Opened inside another screen (the site drawing): back and done save, then hand the design back instead of leaving the page. */
  onDone?: (design: PergolaDesign) => void;
  /** "Pergola 2" when the quote has more than one */
  heading?: string;
}) {
  const [d, setD] = useState<PergolaDesign>(initial);
  const [mode, setMode] = useState<"fans" | "lights">("fans");
  const [selPost, setSelPost] = useState<number | null>(null);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  const view = useRef<Pergola3DHandle>(null);
  const pal = useMemo(() => designPalette(d, choices), [d, choices]);
  const checks = designChecklist(d);
  const done = checks.filter((c) => c.done).length;
  const fanOn = !!d.fan && d.fan !== NONE, puck = lightKind(d.light) === "puck";
  const W = d.width ?? PREVIEW_SIZE.width, D = d.depth ?? PREVIEW_SIZE.depth, H = d.height ?? PREVIEW_SIZE.height;

  const set = (patch: Partial<PergolaDesign>) => { if (readOnly) return; setD((x) => ({ ...x, ...patch })); setStatus("dirty"); };

  // Save a moment after the last change.
  const latest = useRef(d); latest.current = d;
  const doSave = () => new Promise<void>((resolve) => {
    setStatus("saving"); setErr(null);
    const shot = view.current?.snapshot() ?? null;
    start(async () => {
      const r = await save(JSON.stringify(latest.current), shot).catch(() => ({ ok: false, error: "Couldn't reach the server. Check the connection." }));
      setStatus(r.ok ? "saved" : "error"); setErr(r.ok ? null : r.error ?? "Couldn't save."); resolve();
    });
  });
  useEffect(() => {
    if (status !== "dirty") return;
    const t = setTimeout(() => { void doSave(); }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, status]);
  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (status === "dirty" || status === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [status]);

  // Posts: add to a row (in the middle of its biggest gap), remove the selected one, nudge it. postLayout keeps them 1 ft from the ends.
  const layout = postLayout(d);
  const setPosts = (posts: Post[]) => set({ posts });
  function addPost(row: Post["row"]) {
    const xs = [POST_EDGE, ...layout.filter((p) => p.row === row).map((p) => p.x), W - POST_EDGE].sort((a, b) => a - b);
    let at = W / 2, gap = -1;
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > gap) { gap = xs[i] - xs[i - 1]; at = (xs[i] + xs[i - 1]) / 2; }
    if (layout.filter((p) => p.row === row).length >= LIMITS.maxPosts) return;
    setPosts([...layout.map(({ row: r, x }) => ({ row: r, x })), { row, x: Math.round(at * 2) / 2 }]); setSelPost(null);
  }
  function removePost(i: number) { setPosts(layout.filter((_, k) => k !== i).map(({ row, x }) => ({ row, x }))); setSelPost(null); }
  function nudgePost(i: number, by: number) {
    setPosts(layout.map((p, k) => ({ row: p.row, x: k === i ? Math.min(W - POST_EDGE, Math.max(POST_EDGE, p.x + by)) : p.x })));
  }
  /** Width changed: custom posts keep their place proportionally. */
  function setWidth(v: number | null) {
    const oldW = W, newW = v ?? PREVIEW_SIZE.width;
    set({ width: v, ...(d.posts ? { posts: layout.map((p) => ({ row: p.row, x: POST_EDGE + ((p.x - POST_EDGE) * (newW - POST_EDGE * 2)) / Math.max(1, oldW - POST_EDGE * 2) })) } : {}) });
  }

  // Privacy walls: one per side, each with how far down from the top it comes.
  const sides = privacySides(d);
  const wallOn = (s: Side) => d.privacy.find((w) => w.side === s);
  const toggleWall = (s: Side) => set({ privacy: wallOn(s) ? d.privacy.filter((w) => w.side !== s) : [...d.privacy, { side: s, drop: Math.min(4, H) }] });
  const setDrop = (s: Side, drop: number) => set({ privacy: d.privacy.map((w) => (w.side === s ? { ...w, drop: Math.min(H, Math.max(1, drop)) } : w)) });

  function tapPlan(s: Spot, remove: number | null) {
    const key = mode;
    const list = d[key];
    if (remove !== null) set({ [key]: list.filter((_, i) => i !== remove) } as Partial<PergolaDesign>);
    else if (list.length < (key === "fans" ? LIMITS.maxFans : LIMITS.maxLights)) set({ [key]: [...list, s] } as Partial<PergolaDesign>);
  }
  const pickFan = (k: string) => { set({ fan: k, fans: k === NONE ? [] : d.fans.length ? d.fans : [{ x: 0.5, y: 0.5 }] }); if (k !== NONE) setMode("fans"); };
  const pickLight = (k: string) => {
    const p = lightKind(k) === "puck";
    set({ light: k, lights: p ? (d.lights.length ? d.lights : spread(4, W, D)) : [] });
    if (p) setMode("lights");
  };

  const views: { key: ViewName; label: string }[] = [{ key: "corner", label: "Corner" }, { key: "front", label: "Front" }, { key: "under", label: "Underneath" }, { key: "top", label: "Top" }];
  const statusText = readOnly ? "View only" : status === "saving" ? "Saving…" : status === "dirty" ? "Changes not saved yet" : status === "error" ? "Not saved" : "Saved ✓";

  return (
    <div className={show ? "fixed inset-0 z-50 bg-[#dfe9f3]" : "space-y-3"}>
      {!show && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {onDone
              ? <button type="button" onClick={async () => { if (!readOnly) await doSave(); onDone(latest.current); }} className="text-sm text-violet-700 hover:underline">← {title}</button>
              : <Link href={backHref} className="text-sm text-violet-700 hover:underline">← {title}</Link>}
            <h1 className="text-2xl font-bold text-slate-900">{heading ? `${heading} designer` : "Pergola designer"}</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-sm ${status === "error" ? "text-red-700" : status === "saved" ? "text-green-700" : "text-slate-500"}`}>{statusText}</span>
            <button type="button" onClick={() => setShow(true)} className="min-h-11 rounded-xl border border-violet-300 px-4 text-sm font-semibold text-violet-800">⛶ Show client</button>
          </div>
        </div>
      )}
      {err && !show && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{err}</p>}

      <div className={show ? "h-full" : "grid gap-3 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start"}>
        {/* 3D: stays in view while the rep scrolls the choices on a phone or iPad */}
        <div className={show ? "relative h-full" : "sticky top-[calc(3rem+max(0.625rem,env(safe-area-inset-top)))] z-10 -mx-4 sm:mx-0"}>
          <div className={show ? "h-full" : "relative h-[34vh] min-h-[230px] overflow-hidden bg-[#dfe9f3] sm:rounded-2xl sm:border sm:border-slate-200 md:h-[52vh] lg:h-[calc(100vh-13rem)]"}>
            <Pergola3D ref={view} design={d} palette={pal} className="h-full w-full" />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2">
              <div className="pointer-events-auto flex gap-1 rounded-full bg-white/85 p-1 shadow backdrop-blur">
                {views.map((v) => <button key={v.key} type="button" onClick={() => view.current?.setView(v.key)} className="rounded-full px-3 py-1.5 text-xs font-semibold text-slate-700 active:bg-violet-100">{v.label}</button>)}
              </div>
              <div className="pointer-events-auto flex items-center gap-2">
                <ArButton name={heading ?? "Pergola"} disabledReason={!d.width || !d.depth ? "Set the size first." : null}
                  getModel={async () => (await import("./pergola-3d")).buildPergola(d, pal)}
                  className="rounded-full bg-violet-700 px-3 py-2 text-xs font-semibold text-white shadow disabled:opacity-60 sm:text-sm" />
                {show && <button type="button" onClick={() => setShow(false)} className="rounded-full bg-slate-900/85 px-4 py-2 text-sm font-semibold text-white shadow">✕ Close</button>}
              </div>
            </div>
            <p className="pointer-events-none absolute bottom-2 left-3 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm">
              {d.width && d.depth ? `${ft(d.width)} × ${ft(d.depth)}` : "Size not set"}{d.top ? ` · ${d.top === "solid" ? "Solid" : "Lattice"} top` : ""} · drag to turn, pinch to zoom</p>
          </div>
        </div>

        {!show && (
          <div className="space-y-3">
            {extra?.(doSave)}
            {/* Checklist */}
            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className={h2}>Checklist</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${done === checks.length ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>{done} of {checks.length} done</span>
              </div>
              <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-1">
                {checks.map((c) => (
                  <li key={c.key} className="flex items-start gap-2">
                    <span aria-hidden className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${c.done ? "bg-green-600 text-white" : "border-2 border-slate-300"}`}>{c.done ? "✓" : ""}</span>
                    <span className={c.done ? "text-slate-700" : "font-medium text-slate-900"}>{c.label}{c.value && <span className="text-slate-500"> · {c.value}</span>}</span>
                  </li>))}
              </ul>
              {done === checks.length
                ? <p className="text-xs text-green-800">All set. This shows on the proposal and goes to the pergola installer&apos;s work order.</p>
                : <p className="text-xs text-slate-500">The quote can&apos;t be sent or presented until every item is checked.</p>}
            </section>

            <fieldset disabled={readOnly} className="space-y-3">
              {/* Size */}
              <section className={card}>
                <h2 className={h2}>Size</h2>
                <div className="grid grid-cols-3 gap-2">
                  <Stepper label="Width" value={d.width} min={LIMITS.min} max={LIMITS.max} onChange={setWidth} />
                  <Stepper label="Depth" value={d.depth} min={LIMITS.min} max={LIMITS.max} onChange={(v) => set({ depth: v })} />
                  <Stepper label="Height" value={d.height} min={LIMITS.minHeight} max={LIMITS.maxHeight} onChange={(v) => set({ height: v })} />
                </div>
                <p className="text-xs text-slate-500">Overall size of the roof, edge to edge: width across the front, depth front to back. Height is to the bottom of the beam.</p>
                <Chips value={d.mount} onPick={(k) => set({ mount: k as PergolaDesign["mount"] })}
                  options={[{ key: "freestanding", label: "Freestanding" }, { key: "attached", label: "Attached to house" }]} />
                {d.mount === "attached" && (
                  <div className="grid grid-cols-3 gap-2">
                    {(["straight", "corner-left", "corner-right"] as const).map((w) => (
                      <button key={w} type="button" onClick={() => set({ wall: w, ...(d.posts ? { posts: null } : {}) })} aria-pressed={d.wall === w}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs font-medium transition active:scale-95 ${d.wall === w ? "border-violet-600 bg-violet-50 text-violet-900 ring-2 ring-violet-300" : "border-slate-200 text-slate-700"}`}>
                        <svg viewBox="0 0 40 30" className="h-8 w-10" aria-hidden>
                          <rect x={w === "corner-left" ? 4 : 2} y={2} width={w === "straight" ? 36 : 34} height={5} fill="#d6c7b0" />
                          {w === "corner-left" && <rect x={2} y={2} width={5} height={26} fill="#d6c7b0" />}
                          {w === "corner-right" && <rect x={33} y={2} width={5} height={26} fill="#d6c7b0" />}
                          <rect x={w === "corner-left" ? 9 : 8} y={9} width={22} height={16} fill="none" stroke="#7c3aed" strokeWidth={1.6} />
                        </svg>
                        {WALL_LABEL[w]}
                      </button>))}
                  </div>
                )}
              </section>

              {/* Top */}
              <section className={card}>
                <h2 className={h2}>Top style</h2>
                <div className="grid grid-cols-2 gap-2">
                  {([["lattice", "Lattice", "Open slats, filtered shade"], ["solid", "Solid", "Full shade, rain cover"]] as const).map(([k, l, s]) => (
                    <button key={k} type="button" onClick={() => set({ top: k })} aria-pressed={d.top === k}
                      className={`rounded-xl border p-3 text-left transition active:scale-95 ${d.top === k ? "border-violet-600 bg-violet-50 ring-2 ring-violet-300" : "border-slate-200"}`}>
                      <span className="block font-semibold text-slate-900">{l}</span><span className="block text-xs text-slate-500">{s}</span></button>))}
                </div>
              </section>

              <section className={card}>
                <h2 className={h2}>Main post color</h2>
                <Swatches list={choices.postColors} value={d.postColor} label="Post colors" onPick={(n) => set({ postColor: n })} />
              </section>
              <section className={card}>
                <div className="flex items-center justify-between gap-2"><h2 className={h2}>Rafter color</h2>
                  {d.postColor && choices.rafterColors.some((c) => c.name === d.postColor) && d.rafterColor !== d.postColor &&
                    <button type="button" onClick={() => set({ rafterColor: d.postColor })} className="text-sm font-medium text-violet-700">Same as posts</button>}</div>
                <Swatches list={choices.rafterColors} value={d.rafterColor} label="Rafter colors" onPick={(n) => set({ rafterColor: n })} />
              </section>
              <section className={card}>
                <h2 className={h2}>Top cover color</h2>
                {d.top === "lattice"
                  ? <p className="text-sm text-slate-500">A lattice top has no cover. Switch to Solid to choose one.</p>
                  : <><Swatches list={choices.coverColors} value={d.coverColor} label="Top cover colors" onPick={(n) => set({ coverColor: n })} />
                    <p className="text-xs text-slate-500">The top of the solid roof, seen from above. Tap <b>Top</b> on the 3D view to show the client.</p></>}
              </section>
              <section className={card}>
                <h2 className={h2}>Ceiling color</h2>
                {d.top === "lattice"
                  ? <p className="text-sm text-slate-500">A lattice top has no ceiling, so there&apos;s nothing to pick. Switch to Solid to choose one.</p>
                  : <><Swatches list={choices.ceilingColors} value={d.ceilingColor} label="Ceiling colors" onPick={(n) => set({ ceilingColor: n })} />
                    <p className="text-xs text-slate-500">The underside of the solid roof. Tap <b>Underneath</b> on the 3D view to show the client.</p></>}
              </section>

              <section className={card}>
                <h2 className={h2}>Fan</h2>
                <Chips value={d.fan} onPick={pickFan} options={[{ key: NONE, label: "No fan" }, ...choices.fans.map((f) => ({ key: f, label: f }))]} />
              </section>
              <section className={card}>
                <h2 className={h2}>Lights</h2>
                <Chips value={d.light} onPick={pickLight} options={[{ key: NONE, label: "No lights" }, ...choices.lights.map((f) => ({ key: f, label: f }))]} />
                {d.light && lightKind(d.light) !== "puck" && d.light !== NONE && <p className="text-xs text-slate-500">{lightKind(d.light) === "strip" ? "Strip lights run along the beams, so there's nothing to place." : "String lights hang across the width, front to back."}</p>}
              </section>

              <section className={card}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className={h2}>Posts</h2>
                  {d.posts && <button type="button" onClick={() => { set({ posts: null }); setSelPost(null); }} className="text-sm font-medium text-violet-700">Standard layout</button>}
                </div>
                <p className="text-sm text-slate-600">Drag a post along its beam to move it. Posts always stay at least 1 ft in from the ends (the red strips).</p>
                <PergolaPlan design={d} mode="posts" selectedPost={selPost} onSelectPost={setSelPost} onPostsChange={readOnly ? undefined : setPosts}
                  className="w-full touch-none select-none rounded-xl border border-slate-200" />
                {selPost !== null && layout[selPost] && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-violet-50 p-2 text-sm">
                    <span className="font-medium text-violet-900">{layout[selPost].row === "f" ? "Front" : "Back"} post · {ft(layout[selPost].x)} from the left end</span>
                    <span className="ml-auto flex gap-1">
                      <button type="button" onClick={() => nudgePost(selPost, -0.5)} aria-label="Move left 6 inches" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3">◀ 6″</button>
                      <button type="button" onClick={() => nudgePost(selPost, 0.5)} aria-label="Move right 6 inches" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3">6″ ▶</button>
                      <button type="button" onClick={() => removePost(selPost)} className="min-h-10 rounded-lg border border-red-200 bg-white px-3 text-red-700">Remove</button>
                    </span>
                  </div>)}
                <div className="flex flex-wrap gap-2 text-sm">
                  {(d.mount === "attached" ? (["f"] as const) : (["f", "b"] as const)).map((row) => (
                    <span key={row} className="flex items-center gap-2 rounded-full border border-slate-300 py-1 pl-3 pr-1">
                      {row === "f" ? "Front" : "Back"}: <b>{layout.filter((p) => p.row === row).length}</b>
                      <button type="button" onClick={() => addPost(row)} className="rounded-full bg-slate-100 px-3 py-1 font-semibold active:bg-slate-200">+ Add</button>
                    </span>))}
                </div>
                {layout.filter((p) => p.row === "f").length < 2 && <p className="text-xs text-amber-800">Heads up: the front beam has fewer than 2 posts.</p>}
              </section>

              <section className={card}>
                <h2 className={h2}>Privacy wall</h2>
                <p className="text-sm text-slate-600">2×6 boards running left to right from post to post. Pick the sides, then how far down from the top each one comes.</p>
                <div className="flex flex-wrap gap-2">
                  {sides.map((s) => (
                    <button key={s} type="button" onClick={() => toggleWall(s)} aria-pressed={!!wallOn(s)}
                      className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition active:scale-95 ${wallOn(s) ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
                      {wallOn(s) ? "✓ " : ""}{SIDE_LABEL[s]}</button>))}
                </div>
                {sides.map((s) => { const w = wallOn(s); if (!w) return null; const full = w.drop >= H; return (
                  <div key={s} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 text-sm">
                    <span className="min-w-0 flex-1"><b>{SIDE_LABEL[s]}</b><span className="block text-xs text-slate-500">{dropWords(w, d)}{full ? "" : `, open ${ft(H - w.drop)} at the bottom`}</span></span>
                    <span className="flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white">
                      <button type="button" onClick={() => setDrop(s, Math.min(w.drop, H) - 0.5)} aria-label={`${SIDE_LABEL[s]} wall shorter`} className="w-10 bg-slate-50 text-xl active:bg-slate-200">−</button>
                      <span className="grid min-w-[4.5rem] place-items-center px-1 font-semibold tabular-nums">{full ? "Full" : ft(w.drop)}</span>
                      <button type="button" onClick={() => setDrop(s, w.drop + 0.5)} aria-label={`${SIDE_LABEL[s]} wall longer`} className="w-10 bg-slate-50 text-xl active:bg-slate-200">+</button>
                    </span>
                    {!full && <button type="button" onClick={() => setDrop(s, H)} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium">Full height</button>}
                  </div>); })}
                {d.mount === "attached" && <p className="text-xs text-slate-500">The house side{sides.length < 3 ? "s" : ""} can&apos;t take a privacy wall.</p>}
              </section>

              {(fanOn || puck) && (
                <section className={card}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className={h2}>Placement</h2>
                    {fanOn && puck && (
                      <div className="flex rounded-full bg-slate-100 p-1">
                        {(["fans", "lights"] as const).map((m) => <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
                          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${mode === m ? "bg-white text-violet-800 shadow" : "text-slate-600"}`}>{m === "fans" ? "🌀 Fans" : "💡 Lights"}</button>)}
                      </div>)}
                  </div>
                  <p className="text-sm text-slate-600">Tap the plan to add a {(fanOn && (!puck || mode === "fans")) ? "fan" : "light"}. Tap one to remove it. Front is at the bottom.</p>
                  <PergolaPlan design={d} mode={fanOn && (!puck || mode === "fans") ? "fans" : "lights"} onTap={readOnly ? undefined : (s, r) => { if (!(fanOn && puck)) setMode(fanOn ? "fans" : "lights"); tapPlan(s, r); }}
                    className="w-full touch-manipulation select-none rounded-xl border border-slate-200" />
                  <div className="flex flex-wrap gap-2 text-sm">
                    {fanOn && <span className="rounded-full bg-violet-50 px-3 py-1 text-violet-900">🌀 {d.fans.length} fan{d.fans.length === 1 ? "" : "s"}</span>}
                    {puck && <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-900">💡 {d.lights.length} light{d.lights.length === 1 ? "" : "s"}</span>}
                    {(fanOn && (!puck || mode === "fans")) ? <>
                      <button type="button" onClick={() => set({ fans: [{ x: 0.5, y: 0.5 }] })} className="rounded-full border border-slate-300 px-3 py-1">1 in the center</button>
                      {W >= 16 && <button type="button" onClick={() => set({ fans: [{ x: 0.27, y: 0.5 }, { x: 0.73, y: 0.5 }] })} className="rounded-full border border-slate-300 px-3 py-1">2 side by side</button>}
                      <button type="button" onClick={() => set({ fans: [] })} className="rounded-full border border-slate-300 px-3 py-1">Clear</button>
                    </> : <>
                      {[4, 6, 8].map((k) => <button key={k} type="button" onClick={() => set({ lights: spread(k, W, D) })} className="rounded-full border border-slate-300 px-3 py-1">{k} evenly</button>)}
                      <button type="button" onClick={() => set({ lights: [] })} className="rounded-full border border-slate-300 px-3 py-1">Clear</button>
                    </>}
                  </div>
                </section>
              )}

              <section className={card}>
                <h2 className={h2}>Notes for the installer</h2>
                <textarea value={d.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} placeholder="Anything the installer should know: slope, gutters, outlet location, HOA…"
                  className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-violet-500 sm:text-sm" />
              </section>
            </fieldset>

            {!readOnly && (
              <div className="z-10 flex lg:sticky lg:bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] gap-2 rounded-2xl bg-white/95 p-2 shadow-lg ring-1 ring-slate-200 backdrop-blur">
                <button type="button" onClick={async () => { await doSave(); if (onDone) onDone(latest.current); else window.location.href = backHref; }}
                  className="min-h-12 flex-1 rounded-xl bg-violet-700 px-4 text-base font-semibold text-white active:bg-violet-800">{status === "saving" ? "Saving…" : doneLabel}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
