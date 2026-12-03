"use client";
/** Settings › Drawing shapes › Fill colours & textures: what the Fill tool offers (David 2026-12-03). Saved straight away. */
import { useEffect, useState, useTransition } from "react";
import { saveDrawingFills } from "@/app/(app)/drawings/actions";
import { PATTERNS, type DrawFill } from "@/lib/site-drawing";
import { fillOfChoice } from "@/components/site-drawing/textures";

const input = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";
const rid = () => Math.random().toString(36).slice(2, 10);

/** Shrinks a picture to at most 256 px across, so it stays small enough to keep with the settings. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 256 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
}

function Swatch({ f, big }: { f: DrawFill; big?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { setUrl(fillOfChoice(f)?.url ?? null); }, [f]);
  return <span className={`${big ? "h-14 w-14" : "h-11 w-11"} shrink-0 rounded-lg border border-slate-200`} style={{ backgroundImage: url ? `url(${url})` : undefined, backgroundSize: "28px 28px", backgroundColor: "#fff" }} aria-hidden />;
}

export function FillsEditor({ initial, custom }: { initial: DrawFill[]; custom: boolean }) {
  const [list, setList] = useState(initial);
  const [isCustom, setIsCustom] = useState(custom);
  const [kind, setKind] = useState<"color" | "pattern" | "img">("color");
  const [name, setName] = useState("");
  const [color, setColor] = useState("#16a34a");
  const [pattern, setPattern] = useState(PATTERNS[0].key);
  const [img, setImg] = useState<string | null>(null);
  const [ft, setFt] = useState("4");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (next: DrawFill[] | null, note: string) => start(async () => {
    await saveDrawingFills(next);
    setMsg(note);
  });
  const set = (next: DrawFill[], note: string) => { setList(next); setIsCustom(true); save(next, note); };
  const draft: DrawFill = { id: "new", name: name || "New fill", ...(kind === "color" ? { color } : kind === "pattern" ? { pattern } : { img, ft: Number(ft) || 4 }) };
  const add = () => {
    if (!name.trim()) { setMsg("Give it a name first."); return; }
    if (kind === "img" && !img) { setMsg("Pick a picture first."); return; }
    set([...list, { ...draft, id: rid(), name: name.trim() }], `Added ${name.trim()}.`);
    setName(""); setImg(null);
  };
  return (
    <div className="space-y-3" data-testid="fills-editor">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">{list.map((f, i) => (
        <li key={f.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5" data-testid="fill-row">
          <Swatch f={f} />
          <input defaultValue={f.name} aria-label={`Name of ${f.name}`} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== f.name) set(list.map((x, j) => (j === i ? { ...x, name: v.slice(0, 40) } : x)), `Renamed to ${v}.`); }}
            size={1} className="w-0 min-w-0 flex-1 rounded-md border border-transparent px-2 py-1.5 text-sm font-medium text-slate-900 hover:border-slate-200 focus:border-violet-400" />
          {f.color && <input type="color" value={f.color} aria-label={`Colour of ${f.name}`} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
            onBlur={() => set(list, `Changed ${f.name}.`)} className="h-9 w-11 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5" />}
          <button type="button" onClick={() => set(list.filter((_, j) => j !== i), `Removed ${f.name}.`)} className="rounded-full p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${f.name}`}>✕</button>
        </li>))}
        {!list.length && <li className="text-sm text-slate-500">No fills. The Fill tool will only draw outlines.</li>}
      </ul>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-semibold text-slate-900">Add a fill</p>
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm font-semibold">
          {([["color", "Colour"], ["pattern", "Pattern"], ["img", "Picture (texture)"]] as const).map(([k, l]) => (
            <button type="button" key={k} onClick={() => setKind(k)} aria-pressed={kind === k} className={`flex-1 rounded-md px-2 py-2 ${kind === k ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>{l}</button>))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Swatch f={draft} big />
          <label className="min-w-0 flex-1 text-xs text-slate-600">Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Pool water, Existing grass" className={`${input} block w-full`} /></label>
          {kind === "color" && <label className="text-xs text-slate-600">Colour<input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="block h-11 w-16 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5" /></label>}
          {kind === "pattern" && <label className="text-xs text-slate-600">Pattern<select value={pattern} onChange={(e) => setPattern(e.target.value)} className={`${input} block`}>{PATTERNS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>}
          {kind === "img" && <>
            <label className="text-xs text-slate-600">Picture (top-down, it repeats)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImg(await shrink(f)); }} className="block max-w-full text-sm" /></label>
            <label className="text-xs text-slate-600">One picture covers (ft)<input type="number" step="any" min={0.5} max={200} value={ft} onChange={(e) => setFt(e.target.value)} className={`${input} block w-24`} /></label>
          </>}
          <button type="button" onClick={add} disabled={pending} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">＋ Add</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {msg && <p className="font-medium text-emerald-700" aria-live="polite">✓ {msg}</p>}
        {isCustom && <button type="button" onClick={() => start(async () => { await saveDrawingFills(null); location.reload(); })} className="ml-auto text-slate-500 underline">Put the built-in set back</button>}
      </div>
    </div>
  );
}
