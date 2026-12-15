"use client";
import dynamic from "next/dynamic";
import { ArButton } from "@/components/ar-button";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  DEPTH, DROP_STEP, LIMITS, dropRoom, PIT_HEIGHT, frontEdge, pitFoot, pitPricedFeet, bbqChecklist, bbqLines, bbqPalette, faceFinish, fitAt, ft, islandLength, islandOutline, itemProblems, legLength, legOuterKey,
  newFirepit, newIsland, pitCap, runOf, islandRuns, barRuns, runWords, runStart, shortName, unpricedParts, usesStone, usesStucco, islandLook, islandUses,
  STUCCO_TEXTURES, swatchBg, bbqDeliveryFor, type Accessory, type BbqChoices, type BbqDesign, type BbqPrices, type ColorChoice, type IslandLook, type FaceKey, type Finish, type Firepit, type FirepitStyle, type Island, type Placed, type Run,
} from "@/lib/bbq-design";
import type { Bbq3DHandle, BbqViewName } from "./bbq-3d";
import { BbqPlan, type PlanPick } from "./bbq-plan";

const Bbq3D = dynamic(() => import("./bbq-3d").then((m) => m.Bbq3D), { ssr: false,
  loading: () => <div className="grid h-full w-full place-items-center bg-[#dfe9f3] text-sm text-slate-500">Loading 3D…</div> });

type SaveFn = (json: string, snapshot: string | null) => Promise<{ ok: boolean; error?: string }>;
const card = "rounded-2xl border border-slate-200 bg-white p-4 space-y-3";
const h2 = "font-semibold text-slate-900";
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const uid = () => Math.random().toString(36).slice(2, 10);

function Swatches({ list, value, onPick, empty }: { list: ColorChoice[]; value: string | null; onPick: (name: string) => void; empty: string }) {
  if (!list.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {list.map((c) => {
        const on = c.name === value;
        return (
          <button key={c.name} type="button" onClick={() => onPick(c.name)} aria-pressed={on}
            className={`flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center text-xs font-medium transition active:scale-95 ${on ? "border-violet-600 ring-2 ring-violet-300 text-violet-900" : "border-slate-200 text-slate-700"}`}>
            <span className={`${c.img ? "h-12 w-12 rounded-lg" : "h-8 w-8 rounded-full"} border border-black/10 shadow-inner`} style={{ background: swatchBg(c) }} />
            <span className="leading-tight">{c.name}</span>
          </button>);
      })}
    </div>
  );
}
function Chips<K extends string>({ options, value, onPick }: { options: { key: K; label: string }[]; value: K | null; onPick: (k: K) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onPick(o.key)} aria-pressed={o.key === value}
          className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition active:scale-95 ${o.key === value ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{o.label}</button>))}
    </div>
  );
}
/** Whole feet only (David: islands grow and shrink 1 ft at a time). */
function FeetStepper({ label, value, onChange, min, max, step = 1, placeholder }: { label: string; value: number | null; onChange: (v: number) => void; min: number; max: number; step?: number; placeholder?: number }) {
  const v = value ?? placeholder ?? min;
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-300">
        <button type="button" onClick={() => onChange(Math.max(min, v - step))} aria-label={`${label} shorter`} className="w-12 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">−</button>
        <span className={`grid w-full min-w-0 place-items-center py-2.5 text-base font-semibold tabular-nums ${value === null ? "text-slate-400" : ""}`}>{value === null ? "–" : ft(v)}</span>
        <button type="button" onClick={() => onChange(Math.min(max, v + step))} aria-label={`${label} longer`} className="w-12 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">+</button>
      </div>
    </div>
  );
}
function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={on}
    className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition active:scale-95 ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{on ? "✓ " : ""}{children}</button>;
}

const GROUPS: { label: string; kinds: Accessory["kind"][] }[] = [
  { label: "Grills", kinds: ["grill"] },
  { label: "Burners, griddles, sinks", kinds: ["burner", "griddle", "blackstone", "sink", "ice"] },
  { label: "Doors, drawers & storage", kinds: ["door", "double", "doorDrawer", "drawers", "trash", "fridge"] },
  { label: "Add-ons", kinds: ["extra"] },
];

/**
 * The rep's 3D BBQ island & fire pit builder. Every change shows in 3D right away and saves itself a moment later
 * (with a picture for the proposal). "Show client" hides the controls so the client just sees the design.
 */
export function BbqDesigner({ initial, choices, accessories, prices, save, readOnly, backHref, title, doneLabel = "Save & back to quote", extra, onDone }: {
  initial: BbqDesign; choices: BbqChoices; accessories: Accessory[]; prices: BbqPrices; save: SaveFn; readOnly: boolean; backHref: string; title: string;
  doneLabel?: string; extra?: (saveNow: () => Promise<void>) => React.ReactNode;
  /** Opened inside another screen (the site drawing): back and done save, then hand the design back instead of leaving the page. */
  onDone?: (design: BbqDesign) => void;
}) {
  const [d, setD] = useState<BbqDesign>(initial);
  const [pick, setPick] = useState<PlanPick>(initial.islands.length ? { kind: "island", index: 0 } : initial.firepits.length ? { kind: "pit", index: 0 } : null);
  /** Which island the countertop, stucco and stone picks are for. */
  const [lookIdx, setLookIdx] = useState(0);
  const [selItem, setSelItem] = useState<string | null>(null);
  const [brush, setBrush] = useState<Finish | null>(null);
  const [show, setShow] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  const view = useRef<Bbq3DHandle>(null);
  const acc = useMemo(() => new Map(accessories.map((a) => [a.id, a])), [accessories]);
  const pal = useMemo(() => bbqPalette(d, choices), [d, choices]);
  const checks = bbqChecklist(d, acc);
  const done = checks.filter((c) => c.done).length;
  const bad = new Set(itemProblems(d, acc));
  const lines = bbqLines(d, prices, { islandPerFt: 0, stonePerSqft: 0, barPerFt: 0, pitGas: 0, gasLine: 0, delivery: 0 }, acc);
  const delivery = bbqDeliveryFor(d, prices);
  const total = lines.filter((l) => !l.isOptional).reduce((s, l) => s + l.quantity * l.unitPrice, 0) + delivery;
  const unpriced = unpricedParts(d, prices);

  const set = (patch: Partial<BbqDesign> | ((x: BbqDesign) => BbqDesign)) => {
    if (readOnly) return;
    setD((x) => (typeof patch === "function" ? patch(x) : { ...x, ...patch })); setStatus("dirty");
  };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 4000); return () => clearTimeout(t); }, [note]);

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
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (status === "dirty" || status === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [status]);

  // ── Islands ──
  const islandIdx = pick?.kind === "island" ? pick.index : d.islands.length ? 0 : -1;
  const isl = islandIdx >= 0 ? d.islands[islandIdx] : null;
  /** Re-seat the items on one island after its shape or length changed (each keeps as close to its spot as it can). */
  const refit = (x: BbqDesign, n: number): BbqDesign => {
    let out = x;
    for (const p of x.items.filter((q) => q.island === n)) {
      const a = acc.get(p.productId); if (!a || a.mount === "none") continue;
      const i = out.islands[n];
      const sides = islandRuns(i).map((r) => r.run);
      let run: Run = sides.includes(p.run) ? p.run : "main";
      let at = fitAt(out, acc, n, run, a.w, a.mount, p.at, p.uid);
      for (const other of sides) {
        if (at !== null) break;
        const at2 = fitAt(out, acc, n, other, a.w, a.mount, 0, p.uid);
        if (at2 !== null) { run = other; at = at2; }
      }
      out = { ...out, items: out.items.map((q) => (q.uid === p.uid ? { ...q, run, at: at ?? q.at } : q)) };
    }
    return out;
  };
  const setIsland = (n: number, patch: Partial<Island>, refitItems = false) => set((x) => {
    const next = { ...x, islands: x.islands.map((i, k) => (k === n ? { ...i, ...patch } : i)) };
    return refitItems ? refit(next, n) : next;
  });
  const addIsland = () => {
    if (d.islands.length >= LIMITS.maxIslands) return;
    const n = d.islands.length;
    // A separate island goes in front of everything with a 4 ft walkway, facing back toward the first island.
    set((x) => { const f = frontEdge(x); return { ...x, islands: [...x.islands, { ...newIsland(n), x: x.islands[0]?.x ?? 0, z: f === null ? 0 : Math.ceil(f + 4 + DEPTH / 2) }] }; });
    setPick({ kind: "island", index: n });
  };
  const removeIsland = (n: number) => {
    set((x) => {
      const islands = x.islands.filter((_, k) => k !== n);
      // Island 1's picks are the design's own: when island 1 goes, the next island keeps its own colors by taking that place.
      const lift = n === 0 && islands[0]?.look ? islands[0].look : null;
      if (lift) islands[0] = { ...islands[0], look: null };
      return { ...x, ...(lift ?? {}), islands,
      items: x.items.filter((p) => p.island !== n).map((p) => (p.island > n ? { ...p, island: p.island - 1 } : p)) };
    });
    setLookIdx(0);
    setPick(d.islands.length > 1 ? { kind: "island", index: 0 } : d.firepits.length ? { kind: "pit", index: 0 } : null);
  };
  const setFace = (n: number, k: FaceKey, f: Finish) => setIsland(n, { faces: { ...d.islands[n].faces, [k]: f } });
  const setAllFaces = (n: number, f: Finish) => setIsland(n, { faces: Object.fromEntries(islandOutline(d.islands[n]).map((e) => [e.key, f])) });

  // ── Colors (island 1's are the design's own; later islands can have their own) ──
  const li = lookIdx < d.islands.length ? lookIdx : 0;
  const ownLook = li > 0 && !!d.islands[li]?.look;
  const look = islandLook(d, li);
  const setLook = (patch: Partial<IslandLook>) => {
    if (!ownLook) { set(patch); return; }
    set((x) => ({ ...x, islands: x.islands.map((i, k) => (k === li && i.look ? { ...i, look: { ...i.look, ...patch } } : i)) }));
  };
  const setOwnLook = (on: boolean) => set((x) => ({ ...x, islands: x.islands.map((i, k) => (k === li ? { ...i, look: on ? islandLook(x, 0) : null } : i)) }));
  const lookIsl = d.islands[li];
  // With more than one island, both pickers always show so an island's own stone or stucco can be picked before its sides are painted.
  const multi = d.islands.length > 1;
  const showStucco = multi || usesStucco(d);
  const showStone = multi || usesStone(d);
  const stoneUnused = multi && !!lookIsl && !islandUses(lookIsl, "stone") && (ownLook || li > 0 || !usesStone(d));
  const sharedNote = li > 0 && !ownLook ? "Same as Island 1. Tap \"Its own colors\" to pick different ones." : null;

  // ── Fire pits ──
  const pitIdx = pick?.kind === "pit" ? pick.index : -1;
  const pit = pitIdx >= 0 ? d.firepits[pitIdx] : null;
  const setPit = (n: number, patch: Partial<Firepit>) => set((x) => ({ ...x, firepits: x.firepits.map((p, k) => (k === n ? { ...p, ...patch } : p)) }));
  const addPit = () => {
    if (d.firepits.length >= LIMITS.maxFirepits) return;
    const n = d.firepits.length;
    // A fire pit goes 6 ft in front of everything else.
    set((x) => { const f = frontEdge(x); return { ...x, firepits: [...x.firepits, { ...newFirepit(n, false), x: x.islands[0]?.x ?? 0, z: f === null ? 0 : Math.ceil(f + 6 + 2) }] }; });
    setPick({ kind: "pit", index: n });
  };
  const removePit = (n: number) => { set((x) => ({ ...x, firepits: x.firepits.filter((_, k) => k !== n) })); setPick(d.islands.length ? { kind: "island", index: 0 } : null); };

  // ── Items ──
  /** A message right under the item the rep just tapped, since the 3D view can be off screen on a phone. */
  const [flash, setFlash] = useState<{ id: string; text: string; bad: boolean } | null>(null);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 3500); return () => clearTimeout(t); }, [flash]);
  function addItem(a: Accessory) {
    const n = Math.max(0, islandIdx);
    if (!d.islands[n]) { setNote("Add an island first."); setFlash({ id: a.id, text: "Add an island first (Yard, + Island).", bad: true }); return; }
    if (d.items.length >= LIMITS.maxItems) { setFlash({ id: a.id, text: `That's the most items one design can hold (${LIMITS.maxItems}).`, bad: true }); return; }
    const i = d.islands[n];
    if (a.mount === "none") { set((x) => ({ ...x, items: [...x.items, { uid: uid(), productId: a.id, island: n, run: "main", at: 0 }] })); setFlash({ id: a.id, text: "Added to the quote (it isn't drawn in 3D).", bad: false }); return; }
    const want = a.kind === "grill" ? runOf(i, "main").length / 2 : a.mount === "front" ? (() => {
      // Doors go under the first grill that has nothing below it yet, else next to the others.
      const g = d.items.find((p) => p.island === n && acc.get(p.productId)?.kind === "grill" && !d.items.some((q) => q.island === n && q.run === p.run && acc.get(q.productId)?.mount === "front" && Math.abs(q.at - p.at) < 1));
      return g ? g.at : 0;
    })() : 0;
    let run: Run = "main";
    let at = fitAt(d, acc, n, "main", a.w, a.mount, want);
    // No room on the front: try the leg, then the other sides (the rep can switch sides in the list below).
    for (const r of islandRuns(i).map((x) => x.run).filter((x) => x !== "main")) { if (at !== null) break; at = fitAt(d, acc, n, r, a.w, a.mount, 0); if (at !== null) run = r; }
    if (at === null) {
      const msg = `No room for the ${shortName(a.name)} on ${d.islands.length > 1 ? `island ${n + 1}` : "the island"}. Make it longer or remove something.`;
      setNote(msg); setFlash({ id: a.id, text: msg, bad: true }); return;
    }
    const p: Placed = { uid: uid(), productId: a.id, island: n, run, at };
    set((x) => ({ ...x, items: [...x.items, p] }));
    setSelItem(p.uid);
    setFlash({ id: a.id, text: `Added${d.islands.length > 1 ? ` to island ${n + 1}` : ""}. It's highlighted on the 3D model; drag it to move it.`, bad: false });
  }
  const moveItem = (u: string, island: number, run: Run, want: number) => {
    const p = d.items.find((x) => x.uid === u), a = p && acc.get(p.productId);
    if (!p || !a) return;
    const at = fitAt(d, acc, island, run, a.w, a.mount, want, u);
    setSelItem(u);
    if (at === null) { setNote("No room there. Try another spot."); setD((x) => ({ ...x })); return; }
    set((x) => ({ ...x, items: x.items.map((q) => (q.uid === u ? { ...q, island, run, at } : q)) }));
  };
  /** Doors, drawers and other front items go up or down 1″ at a time (David 2026-12-06). */
  const raiseItem = (u: string, by: number) => {
    const p = d.items.find((x) => x.uid === u); if (!p) return;
    const drop = Math.round(Math.max(0, Math.min((p.drop ?? 0) + dropRoom(d, acc, p), (p.drop ?? 0) - by)) * 12) / 12;
    const next = { ...d, items: d.items.map((q) => (q.uid === u ? { ...q, drop } : q)) };
    setSelItem(u);
    if (itemProblems(next, acc).includes(u) && !itemProblems(d, acc).includes(u)) { setNote("Something's in the way there. Slide it over first."); return; }
    set((x) => ({ ...x, items: x.items.map((q) => (q.uid === u ? { ...q, drop } : q)) }));
  };
  const removeItem = (u: string) => { set((x) => ({ ...x, items: x.items.filter((q) => q.uid !== u) })); setSelItem(null); };
  const selPlaced = selItem ? d.items.find((p) => p.uid === selItem) : null;
  const selAcc = selPlaced ? acc.get(selPlaced.productId) : null;

  const views: { key: BbqViewName; label: string }[] = [{ key: "corner", label: "Corner" }, { key: "front", label: "Cook side" }, { key: "back", label: "Back" }, { key: "top", label: "Top" }];
  const statusText = readOnly ? "View only" : status === "saving" ? "Saving…" : status === "dirty" ? "Changes not saved yet" : status === "error" ? "Not saved" : "Saved ✓";
  const kitchen = accessories.filter((a) => a.mount !== "none" || a.kind === "extra");
  const anyGrill = d.items.some((p) => acc.get(p.productId)?.kind === "grill");
  const numbers = new Map(d.items.filter((p) => acc.get(p.productId)?.mount !== "none").map((p, k) => [p.uid, k + 1]));

  return (
    <div className={show ? "fixed inset-0 z-50 bg-[#dfe9f3]" : "space-y-3"}>
      {!show && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            {onDone
              ? <button type="button" onClick={async () => { if (!readOnly) await doSave(); onDone(latest.current); }} className="text-sm text-violet-700 hover:underline">← {title}</button>
              : <Link href={backHref} className="text-sm text-violet-700 hover:underline">← {title}</Link>}
            <h1 className="text-2xl font-bold text-slate-900">BBQ island &amp; fire pit builder</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-sm ${status === "error" ? "text-red-700" : status === "saved" ? "text-green-700" : "text-slate-500"}`}>{statusText}</span>
            <button type="button" onClick={() => { setShow(true); setSelItem(null); setBrush(null); }} className="min-h-11 rounded-xl border border-violet-300 px-4 text-sm font-semibold text-violet-800">⛶ Show client</button>
          </div>
        </div>
      )}
      {err && !show && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{err}</p>}

      <div className={show ? "h-full" : "grid gap-3 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start"}>
        <div className={show ? "relative h-full" : "sticky top-[calc(3rem+max(0.625rem,env(safe-area-inset-top)))] z-10 -mx-4 sm:mx-0"}>
          <div className={show ? "h-full" : "relative h-[38vh] min-h-[250px] overflow-hidden bg-[#dfe9f3] sm:rounded-2xl sm:border sm:border-slate-200 md:h-[52vh] lg:h-[calc(100vh-13rem)]"}>
            <Bbq3D ref={view} design={d} palette={pal} accessories={accessories} className="h-full w-full" selected={show ? null : selItem} brush={show || readOnly ? null : brush}
              onSelect={show ? undefined : (u) => { setSelItem(u); if (u) { const p = d.items.find((x) => x.uid === u); if (p) setPick({ kind: "island", index: p.island }); } }}
              onMove={show || readOnly ? undefined : moveItem}
              onFace={show || readOnly ? undefined : (n, k) => { if (brush) { setFace(n, k, brush); setPick({ kind: "island", index: n }); } }} />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-2">
              <div className="pointer-events-auto flex gap-1 rounded-full bg-white/85 p-1 shadow backdrop-blur">
                {views.map((v) => <button key={v.key} type="button" onClick={() => view.current?.setView(v.key)} className="rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-700 active:bg-violet-100 sm:px-3">{v.label}</button>)}
              </div>
              <div className="pointer-events-auto flex items-center gap-2">
                <ArButton name={d.islands.length ? "BBQ island" : "Fire pit"} disabledReason={!d.islands.length && !d.firepits.length ? "Add an island or fire pit first." : null}
                  getModel={async () => { const m = await import("./bbq-3d"); const g = m.build(d, pal, acc, null, false); await m.texturesReady(); return g; }}
                  className="rounded-full bg-violet-700 px-3 py-2 text-xs font-semibold text-white shadow disabled:opacity-60 sm:text-sm" />
                {show && <button type="button" onClick={() => setShow(false)} className="rounded-full bg-slate-900/85 px-4 py-2 text-sm font-semibold text-white shadow">✕ Close</button>}
              </div>
            </div>
            {!show && brush && (
              <div className="absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-2xl bg-slate-900/85 p-2 pl-3 text-sm text-white shadow-lg">
                <span className="min-w-0 flex-1">Tap a side to make it <b>{brush === "stone" ? "stacked stone" : "stucco"}</b></span>
                <button type="button" onClick={() => setBrush(brush === "stone" ? "stucco" : "stone")} className="rounded-xl bg-white/15 px-3 py-2 font-semibold">Switch to {brush === "stone" ? "stucco" : "stone"}</button>
                <button type="button" onClick={() => setBrush(null)} className="rounded-xl bg-white px-3 py-2 font-semibold text-slate-900">Done</button>
              </div>)}
            {!show && !brush && selPlaced && selAcc && (
              <div className="absolute inset-x-2 bottom-2 flex flex-wrap items-center gap-2 rounded-2xl bg-white/95 p-2 pl-3 text-sm shadow-lg ring-1 ring-violet-200">
                <span className="min-w-0 flex-1 truncate font-medium text-violet-900">{shortName(selAcc.name)}</span>
                {!readOnly && selAcc.mount !== "none" && <>
                  <button type="button" onClick={() => moveItem(selPlaced.uid, selPlaced.island, selPlaced.run, selPlaced.at - 0.25)} aria-label="Move left 3 inches" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3">◀</button>
                  <button type="button" onClick={() => moveItem(selPlaced.uid, selPlaced.island, selPlaced.run, selPlaced.at + 0.25)} aria-label="Move right 3 inches" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3">▶</button>
                  {selAcc.mount === "front" && <>
                    <button type="button" onClick={() => raiseItem(selPlaced.uid, DROP_STEP)} disabled={!selPlaced.drop} aria-label="Move up 1 inch" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3 disabled:opacity-40">▲</button>
                    <button type="button" onClick={() => raiseItem(selPlaced.uid, -DROP_STEP)} disabled={dropRoom(d, acc, selPlaced) < 0.01} aria-label="Move down 1 inch" className="min-h-10 rounded-lg border border-violet-200 bg-white px-3 disabled:opacity-40">▼</button>
                  </>}
                </>}
                {!readOnly && <button type="button" onClick={() => removeItem(selPlaced.uid)} className="min-h-10 rounded-lg border border-red-200 bg-white px-3 text-red-700">Remove</button>}
                <button type="button" onClick={() => setSelItem(null)} aria-label="Close" className="min-h-10 rounded-lg px-2 text-slate-500">✕</button>
              </div>)}
            {!show && !brush && !selPlaced && (
              <p className="pointer-events-none absolute bottom-2 left-3 right-3 truncate rounded-full bg-white/80 px-3 py-1 text-center text-xs font-medium text-slate-700 shadow-sm sm:right-auto">
                {d.items.length && !readOnly ? "Drag the grill, doors and drawers to move them · " : ""}drag to turn, pinch to zoom</p>)}
            {note && !show && <p className="absolute inset-x-6 top-14 rounded-xl bg-amber-100 px-3 py-2 text-center text-sm font-medium text-amber-950 shadow">{note}</p>}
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm">
                <span className="text-slate-600">Design total on the quote{delivery > 0 && <span className="block text-xs text-slate-500">Includes {usd(delivery)} BBQ island delivery</span>}</span><b className="tabular-nums text-slate-900">{usd(total)}</b>
              </div>
              {unpriced.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">No price set yet for: <b>{unpriced.join(", ")}</b>. Those lines go on the quote at $0 until a manager sets them in Settings, BBQ island designer.</p>}
              {done === checks.length
                ? <p className="text-xs text-green-800">All set. This shows on the proposal and goes to the crew on the job.</p>
                : <p className="text-xs text-slate-500">The quote can&apos;t be sent or presented until every item is checked.</p>}
            </section>

            <fieldset disabled={readOnly} className="space-y-3">
              {/* What's in the yard */}
              <section className={card}>
                <h2 className={h2}>What&apos;s in the yard</h2>
                <div className="flex flex-wrap gap-2">
                  {d.islands.map((i, n) => (
                    <button key={`i${n}`} type="button" onClick={() => setPick({ kind: "island", index: n })} aria-pressed={pick?.kind === "island" && pick.index === n}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold ${pick?.kind === "island" && pick.index === n ? "border-violet-600 bg-violet-50 text-violet-900 ring-2 ring-violet-300" : "border-slate-300 text-slate-700"}`}>
                      🍖 Island {d.islands.length > 1 ? n + 1 : ""}<span className="block text-xs font-normal text-slate-500">{i.length === null ? "size not set" : i.shape === "L" ? `L ${ft(islandLength(i))} × ${ft(legLength(i))}` : `${ft(islandLength(i))} × 3′`}</span></button>))}
                  {d.firepits.map((p, n) => (
                    <button key={`p${n}`} type="button" onClick={() => setPick({ kind: "pit", index: n })} aria-pressed={pick?.kind === "pit" && pick.index === n}
                      className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold ${pick?.kind === "pit" && pick.index === n ? "border-violet-600 bg-violet-50 text-violet-900 ring-2 ring-violet-300" : "border-slate-300 text-slate-700"}`}>
                      🔥 Fire pit {d.firepits.length > 1 ? n + 1 : ""}<span className="block text-xs font-normal text-slate-500">{p.style ? `${ft(pitFoot(p).w)} × ${ft(pitFoot(p).d)}` : "size not set"}</span></button>))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.islands.length < LIMITS.maxIslands && <button type="button" onClick={addIsland} className="min-h-11 rounded-full border border-dashed border-violet-400 px-4 text-sm font-semibold text-violet-800">＋ {d.islands.length ? "Separate island" : "Island"}</button>}
                  {d.firepits.length < LIMITS.maxFirepits && <button type="button" onClick={addPit} className="min-h-11 rounded-full border border-dashed border-orange-400 px-4 text-sm font-semibold text-orange-800">＋ Fire pit</button>}
                </div>
              </section>

              {/* Island */}
              {isl && pick?.kind !== "pit" && (
                <section className={`${card} ring-2 ring-violet-100`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className={h2}>🍖 Island {d.islands.length > 1 ? islandIdx + 1 : ""}</h2>
                    {(d.islands.length > 1 || d.firepits.length > 0) && (
                      <details className="confirm-pop">
                        <summary className="cursor-pointer text-sm font-medium text-red-700">Remove</summary>
                        <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                          <p className="font-medium text-slate-900">Remove this island?</p>
                          <p className="mt-1 text-slate-500">Its grill, doors and drawers go with it.</p>
                          <button type="button" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; removeIsland(islandIdx); }} className="mt-3 w-full rounded-lg bg-red-600 px-4 py-2 font-medium text-white">Yes, remove it</button>
                        </div>
                      </details>)}
                  </div>
                  <Chips value={isl.shape} onPick={(k) => setIsland(islandIdx, { shape: k, ...(k === "straight" ? { barLeg: false } : {}) }, true)}
                    options={[{ key: "straight", label: "Straight" }, { key: "L", label: "L shape" }]} />
                  {isl.shape === "L" && <Chips value={isl.legSide} onPick={(k) => setIsland(islandIdx, { legSide: k }, true)} options={[{ key: "left", label: "Corner on the left" }, { key: "right", label: "Corner on the right" }]} />}
                  <div className="grid grid-cols-2 gap-2">
                    <FeetStepper label={isl.shape === "L" ? "Length (back, outside)" : "Length"} value={isl.length} placeholder={10} min={Math.max(LIMITS.minLength, isl.shape === "L" ? 6 : 0)} max={LIMITS.maxLength}
                      onChange={(v) => setIsland(islandIdx, { length: v }, true)} />
                    {isl.shape === "L"
                      ? <FeetStepper label="Leg length (outside)" value={legLength(isl)} min={LIMITS.minLeg} max={LIMITS.maxLeg} onChange={(v) => setIsland(islandIdx, { legLength: v }, true)} />
                      : <div className="min-w-0"><span className="mb-1 block text-xs font-medium text-slate-500">Depth</span><span className="grid h-[2.9rem] place-items-center rounded-xl bg-slate-50 text-base font-semibold text-slate-600">3′ (standard)</span></div>}
                  </div>
                  <p className="text-xs text-slate-500">1 ft steps. {isl.shape === "L" ? `Countertop: ${ft(islandLength(isl) + legLength(isl) - DEPTH)} along the cook side (the corner counts once). Both legs are 3 ft deep.` : "Standard depth is 3 ft."}</p>

                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <h3 className="text-sm font-semibold text-slate-900">Backsplash with bar seating</h3>
                    <div className="flex flex-wrap gap-2">
                      <Toggle on={isl.bar} onClick={() => setIsland(islandIdx, { bar: !isl.bar })}>Along the back</Toggle>
                      {isl.shape === "L" && <Toggle on={isl.barLeg} onClick={() => setIsland(islandIdx, { barLeg: !isl.barLeg })}>Along the outside of the L</Toggle>}
                    </div>
                    <p className="text-xs text-slate-500">Raises the back to bar height (42″) with a bar top overhang for stools.</p>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">Facing, side by side</h3>
                      <span className="flex gap-1">
                        <button type="button" onClick={() => setAllFaces(islandIdx, "stucco")} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium">All stucco</button>
                        <button type="button" onClick={() => setAllFaces(islandIdx, "stone")} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium">All stone</button>
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {islandOutline(isl).map((e) => {
                        const f = faceFinish(isl, e.key);
                        const bar = (e.key === "back" && isl.bar) || (isl.shape === "L" && isl.barLeg && e.key === legOuterKey(isl));
                        return (
                          <li key={e.key} className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 text-sm text-slate-700">{e.label}<span className="block text-xs text-slate-400">{ft(e.len)}{bar ? " · bar side" : ""}</span></span>
                            <span className="flex shrink-0 rounded-full bg-slate-100 p-1">
                              {(["stucco", "stone"] as const).map((k) => (
                                <button key={k} type="button" onClick={() => setFace(islandIdx, e.key, k)} aria-pressed={f === k}
                                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${f === k ? "bg-white text-violet-800 shadow" : "text-slate-600"}`}>{k === "stone" ? "Stacked stone" : "Stucco"}</button>))}
                            </span>
                          </li>);
                      })}
                    </ul>
                    {!readOnly && <button type="button" onClick={() => setBrush(brush ? null : "stone")} className={`min-h-11 w-full rounded-xl border px-4 text-sm font-semibold ${brush ? "border-violet-700 bg-violet-700 text-white" : "border-violet-300 text-violet-800"}`}>
                      {brush ? "✓ Tapping sides on the 3D model" : "🖌️ Or tap the sides on the 3D model"}</button>}
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <h3 className="text-sm font-semibold text-slate-900">Where it sits</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid grid-cols-3 gap-1">
                        <span /><button type="button" onClick={() => setIsland(islandIdx, { z: isl.z - 1 })} aria-label="Move back 1 ft" className="h-10 w-10 rounded-lg border border-slate-300">▲</button><span />
                        <button type="button" onClick={() => setIsland(islandIdx, { x: isl.x - 1 })} aria-label="Move left 1 ft" className="h-10 w-10 rounded-lg border border-slate-300">◀</button>
                        <span className="grid place-items-center text-[10px] text-slate-400">1 ft</span>
                        <button type="button" onClick={() => setIsland(islandIdx, { x: isl.x + 1 })} aria-label="Move right 1 ft" className="h-10 w-10 rounded-lg border border-slate-300">▶</button>
                        <span /><button type="button" onClick={() => setIsland(islandIdx, { z: isl.z + 1 })} aria-label="Move forward 1 ft" className="h-10 w-10 rounded-lg border border-slate-300">▼</button><span />
                      </span>
                      <button type="button" onClick={() => setIsland(islandIdx, { rot: (((isl.rot + 90) % 360) as Island["rot"]) })} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-medium">↻ Turn 90°</button>
                    </div>
                    <p className="text-xs text-slate-500">Or drag the islands and fire pits on the plan below.</p>
                  </div>
                </section>
              )}

              {/* Fire pit */}
              {pit && (
                <section className={`${card} ring-2 ring-orange-100`}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className={h2}>🔥 Fire pit {d.firepits.length > 1 ? pitIdx + 1 : ""}</h2>
                    {(d.firepits.length > 1 || d.islands.length > 0) && <button type="button" onClick={() => removePit(pitIdx)} className="text-sm font-medium text-red-700">Remove</button>}
                  </div>
                  <p className="text-sm text-slate-600">Built like the islands: steel frame, stucco or stacked stone, with a countertop cap.</p>
                  <Chips value={pit.style} onPick={(k) => setPit(pitIdx, { style: k, ...(k === "square" ? { width: pit.length } : {}) })}
                    options={[{ key: "square" as FirepitStyle, label: "⬛ Square" }, { key: "rect" as FirepitStyle, label: "▬ Rectangle" }]} />
                  {pit.style && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <FeetStepper label={pit.style === "square" ? "Size" : "Length"} value={pit.length} min={3} max={12} onChange={(v) => setPit(pitIdx, { length: v, ...(pit.style === "square" ? { width: v } : {}) })} />
                        {pit.style === "rect" ? <FeetStepper label="Width" value={pit.width} min={3} max={12} onChange={(v) => setPit(pitIdx, { width: v })} /> : <span />}
                        <div className="min-w-0">
                          <span className="mb-1 block text-xs font-medium text-slate-500">Height (max 20″)</span>
                          <div className="flex items-stretch overflow-hidden rounded-xl border border-slate-300">
                            <button type="button" onClick={() => setPit(pitIdx, { height: Math.max(PIT_HEIGHT.min, pit.height - 1 / 12) })} aria-label="Fire pit lower" className="w-10 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">−</button>
                            <span className="grid w-full min-w-0 place-items-center py-2.5 text-base font-semibold tabular-nums">{Math.round(pit.height * 12)}″</span>
                            <button type="button" onClick={() => setPit(pitIdx, { height: Math.min(PIT_HEIGHT.max, pit.height + 1 / 12) })} aria-label="Fire pit taller" className="w-10 shrink-0 bg-slate-50 text-xl text-slate-700 active:bg-slate-200">+</button>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500">Priced like the islands by one side (the longest): {pitPricedFeet(pit)} lin ft.</p>
                      <Chips value={pit.finish} onPick={(k) => setPit(pitIdx, { finish: k })} options={[{ key: "stucco", label: "Stucco" }, { key: "stone", label: "Stacked stone" }]} />
                      <p className="text-xs text-slate-500">The cap matches the countertop. Colors are picked below with the islands.</p>
                    </>)}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900">Wood or gas</h3>
                    <Chips value={pit.fuel} onPick={(k) => setPit(pitIdx, { fuel: k })} options={[{ key: "wood", label: "🪵 Wood burning" }, { key: "gas", label: "🔥 Gas with fire glass" }]} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {([["◀", -1, 0], ["▶", 1, 0], ["▲", 0, -1], ["▼", 0, 1]] as const).map(([l, dx, dz]) => <button key={l} type="button" onClick={() => setPit(pitIdx, { x: pit.x + dx, z: pit.z + dz })} className="h-10 w-10 rounded-lg border border-slate-300">{l}</button>)}
                    {pit.style === "rect" ? <button type="button" onClick={() => setPit(pitIdx, { rot: (((pit.rot + 90) % 360) as Firepit["rot"]) })} className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm">↻ Turn 90°</button> : null}
                  </div>
                </section>
              )}

              {/* Colors: with more than one island, pick which island they're for */}
              {d.islands.length > 1 && (
                <section className={card}>
                  <h2 className={h2}>Colors for</h2>
                  <div className="flex flex-wrap gap-2">
                    {d.islands.map((i, n) => <Toggle key={n} on={li === n} onClick={() => setLookIdx(n)}>Island {n + 1}{n > 0 && i.look ? " ★" : ""}</Toggle>)}
                  </div>
                  {li > 0 && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Toggle on={!ownLook} onClick={() => setOwnLook(false)}>Same as Island 1</Toggle>
                      <Toggle on={ownLook} onClick={() => setOwnLook(true)}>Its own colors</Toggle>
                    </div>)}
                  <p className="mt-2 text-xs text-slate-500">{li === 0 ? `Island 1's picks${d.firepits.length ? " (the fire pits use them too)" : ""}. Islands set to "Same as Island 1" follow them.` : ownLook ? `Picks below change Island ${li + 1} only.` : sharedNote}</p>
                </section>)}

              {/* Countertop */}
              {d.islands.length > 0 && (
                <section className={card}>
                  <h2 className={h2}>Countertop{d.islands.length > 1 ? ` · Island ${li + 1}` : ""}</h2>
                  <Chips value={look.counterStyle} onPick={(k) => setLook({ counterStyle: k })} options={choices.counterStyles.map((s) => ({ key: s, label: s }))} />
                  <Swatches list={choices.counterColors} value={look.counterColor} onPick={(n) => setLook({ counterColor: n })} empty="No countertop colors set up yet (Settings, BBQ island designer)." />
                </section>)}
              {d.firepits.length > 0 && (
                <section className={card}>
                  <h2 className={h2}>Fire pit cap tile</h2>
                  {d.islands.length > 0 && <p className="text-xs text-slate-500">{d.capColor ? "" : d.counterColor ? `Matches the countertop (${d.counterColor}) unless you pick another.` : "Matches the countertop unless you pick another."}
                    {d.capColor && <button type="button" onClick={() => set({ capColor: null })} className="font-semibold text-violet-700 underline">Match the countertop instead</button>}</p>}
                  <Swatches list={choices.counterColors} value={pitCap(d)} onPick={(n) => set({ capColor: n })} empty="No tile colors set up yet (Settings, BBQ island designer)." />
                </section>)}
              {showStucco && (
                <section className={card}>
                  <h2 className={h2}>Stucco{d.islands.length > 1 ? ` · Island ${li + 1}` : ""}</h2>
                  <div className="grid grid-cols-2 gap-2">
                    {STUCCO_TEXTURES.map((t) => {
                      const on = look.stuccoTexture === t.key;
                      return (
                        <button key={t.key} type="button" onClick={() => setLook({ stuccoTexture: t.key })} aria-pressed={on}
                          className={`flex items-center gap-3 rounded-xl border p-2 text-left text-sm font-medium transition active:scale-95 ${on ? "border-violet-600 ring-2 ring-violet-300 text-violet-900" : "border-slate-200 text-slate-700"}`}>
                          <span className="h-12 w-12 shrink-0 rounded-lg border border-black/10" style={{ background: swatchBg({ hex: "#ddd", img: t.img }) }} />
                          <span className="leading-tight">{t.label}</span>
                        </button>);
                    })}
                  </div>
                  <Swatches list={choices.stuccoColors} value={look.stuccoColor} onPick={(n) => setLook({ stuccoColor: n })} empty="No stucco colors set up yet." />
                </section>)}
              {showStone && (
                <section className={card}>
                  <h2 className={h2}>Stacked stone color{d.islands.length > 1 ? ` · Island ${li + 1}` : ""}</h2>
                  {stoneUnused && <p className="text-xs text-slate-500">Island {li + 1} has no stacked stone sides yet. Set its sides to Stacked stone under &quot;Facing, side by side&quot; to use this color.</p>}
                  <Swatches list={choices.stoneColors} value={look.stoneColor} onPick={(n) => setLook({ stoneColor: n })} empty="No stacked stone colors set up yet." />
                </section>)}

              {/* Grill & accessories from the price book */}
              {d.islands.length > 0 && (
                <section className={card}>
                  <div>
                    <h2 className={h2}>Grill &amp; accessories</h2>
                    <p className="text-sm text-slate-600">From the price book. Tap <b>Add</b> to put one on {d.islands.length > 1 ? <b>island {islandIdx + 1}</b> : "the island"}, then drag it on the 3D model to move it.</p>
                  </div>
                  {!kitchen.length && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">No BBQ Kitchen items in the price book yet.</p>}
                  {GROUPS.map((gr) => {
                    const list = kitchen.filter((a) => gr.kinds.includes(a.kind)); if (!list.length) return null;
                    return (
                      <div key={gr.label} className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{gr.label}</h3>
                        <ul className="space-y-1.5">
                          {list.map((a) => {
                            const count = d.items.filter((p) => p.productId === a.id).length;
                            return (
                              <li key={a.id} className="rounded-xl border border-slate-200 p-2">
                                <div className="flex items-center gap-3">
                                {a.hasImage
                                  // eslint-disable-next-line @next/next/no-img-element
                                  ? <img src={`/settings/price-book/photo/${a.id}`} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-slate-50 object-cover" loading="lazy" />
                                  : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-slate-100 text-xl" aria-hidden>{a.kind === "grill" ? "🔥" : a.mount === "top" ? "🍳" : a.kind === "extra" ? "➕" : "🚪"}</span>}
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-medium leading-tight text-slate-900">{shortName(a.name)}</span>
                                  <span className="block text-xs text-slate-500">{a.builtIn ? "Homeowner supplies · not priced" : usd(a.price)}{a.mount !== "none" ? ` · ${Math.round(a.w * 12)}″ wide` : ""}{count ? ` · ${count} placed` : ""}</span>
                                </span>
                                <button type="button" onClick={() => addItem(a)} className="min-h-10 shrink-0 rounded-lg bg-violet-700 px-3 text-sm font-semibold text-white active:bg-violet-800">Add</button>
                                </div>
                                {flash?.id === a.id && <p role="status" className={`mt-2 rounded-lg px-3 py-1.5 text-xs font-medium ${flash.bad ? "bg-amber-100 text-amber-950" : "bg-emerald-50 text-emerald-900"}`}>{flash.text}</p>}
                              </li>);
                          })}
                        </ul>
                      </div>);
                  })}
                  {d.items.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-3">
                      <h3 className="text-sm font-semibold text-slate-900">On the islands</h3>
                      <ul className="space-y-1.5">
                        {d.items.map((p) => {
                          const a = acc.get(p.productId); const i = d.islands[p.island]; if (!a || !i) return null;
                          return (
                            <li key={p.uid} className={`flex flex-wrap items-center gap-2 rounded-xl p-2 text-sm ${p.uid === selItem ? "bg-violet-50 ring-1 ring-violet-200" : bad.has(p.uid) ? "bg-red-50" : "bg-slate-50"}`}>
                              <button type="button" onClick={() => setSelItem(p.uid)} className="min-w-0 flex-1 text-left">
                                <span className="block font-medium text-slate-900">{numbers.get(p.uid) ? `${numbers.get(p.uid)}. ` : ""}{shortName(a.name)}</span>
                                <span className="block text-xs text-slate-500">{a.mount === "none" ? "Add-on" : `${d.islands.length > 1 ? `Island ${p.island + 1}, ` : ""}${runWords(i, p.run)}${a.mount === "top" ? " countertop" : ""}, ${ft(Math.round(p.at * 4) / 4)} from ${runStart(i, p.run)}${a.mount === "front" && p.drop ? `, ${Math.round(p.drop * 12)}″ lower` : ""}`}{bad.has(p.uid) ? " · doesn't fit, move it" : ""}</span>
                              </button>
                              {a.mount !== "none" && !readOnly && (
                                <label className="flex items-center gap-1 text-xs text-slate-500"><span className="sr-only">Side</span>
                                  <select value={p.run} onChange={(e) => moveItem(p.uid, p.island, e.target.value as Run, islandRuns(i).find((r) => r.run === e.target.value)!.length / 2)}
                                    className="min-h-9 rounded-lg border border-slate-300 bg-white px-1.5 text-base text-slate-800 sm:text-xs">
                                    {islandRuns(i).map((r) => <option key={r.run} value={r.run} disabled={a.mount === "top" && barRuns(i).includes(r.run)}>{r.label}{a.mount === "top" && barRuns(i).includes(r.run) ? " (bar)" : ""}</option>)}
                                  </select></label>)}
                              {d.islands.length > 1 && a.mount !== "none" && <button type="button" onClick={() => moveItem(p.uid, (p.island + 1) % d.islands.length, "main", runOf(d.islands[(p.island + 1) % d.islands.length], "main").length / 2)} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">Next island</button>}
                              <button type="button" onClick={() => removeItem(p.uid)} aria-label={`Remove ${shortName(a.name)}`} className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs text-red-700">Remove</button>
                            </li>);
                        })}
                      </ul>
                    </div>)}
                </section>)}

              {/* Gas */}
              {(anyGrill || d.firepits.some((p) => p.fuel === "gas") || d.gasLine) && (
                <section className={card}>
                  <h2 className={h2}>Gas</h2>
                  <Chips value={d.gas} onPick={(k) => set({ gas: k })} options={[{ key: "propane", label: "Propane" }, { key: "natural", label: "Natural gas" }]} />
                  <Toggle on={d.gasLine} onClick={() => set({ gasLine: !d.gasLine })}>Run a gas line</Toggle>
                  <p className="text-xs text-slate-500">A gas line or gas fire pit adds the Accept / Decline permit choice to the proposal.</p>
                </section>)}

              {/* Plan */}
              <section className={card}>
                <h2 className={h2}>Layout (from above)</h2>
                <p className="text-sm text-slate-600">Drag an island or fire pit to move it. The purple arrow is the cook side. Stacked stone sides are the thick brown lines.</p>
                <BbqPlan design={d} accessories={accessories} pick={pick} onPick={(p) => { if (p) setPick(p); }} numbers={numbers}
                  onMoveObject={readOnly ? undefined : (kind, n, x, z) => (kind === "island" ? setIsland(n, { x, z }) : setPit(n, { x, z }))}
                  className="aspect-[4/3] w-full touch-none select-none rounded-xl border border-slate-200" />
              </section>

              <section className={card}>
                <h2 className={h2}>Notes for the crew</h2>
                <textarea value={d.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} placeholder="Anything the crew should know: outlet location, gas meter side, slope, HOA…"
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
