"use client";
/** What the camera measured, before it goes on the drawing: sizes, how well each outline closed, and the taped side. */
import { useMemo, useState } from "react";
import { areaFt, cameraPlan, pathFt, scaleShapes, straightSides, tapeScale, type CameraResult, type PlanShape } from "@/lib/camera-measure";
import { fmtFt } from "./geometry";

const color = (i: number) => (i ? "#0d9488" : "#16a34a");
const GRADE = { good: "text-green-700", fair: "text-amber-700", poor: "text-red-700" };
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";
const button = "inline-flex w-full items-center justify-center rounded-xl px-3.5 py-3.5 text-base font-semibold active:scale-[.98] disabled:opacity-40";

export function CameraPanel({ result, onPlace, onAgain, onDiscard }: {
  result: CameraResult;
  /** `note` is kept on each shape, so later it's clear how it was measured */
  onPlace: (shapes: PlanShape[], note: string) => void;
  onAgain: () => void;
  onDiscard: () => void;
}) {
  const plan = useMemo(() => cameraPlan(result), [result]);
  const sides = useMemo(() => straightSides(plan), [plan]);
  const [pick, setPick] = useState(() => sides.reduce((m, s, i) => (s.ft > sides[m].ft ? i : m), 0));
  const [ft, setFt] = useState("");
  const [inch, setInch] = useState("");

  const side = sides[pick], taped = Number(ft || 0) + Number(inch || 0) / 12;
  const typed = !!side && (ft !== "" || inch !== "");
  const k = typed ? tapeScale(side.ft, taped) : null;
  const shapes = k ? scaleShapes(plan, k) : plan;
  const place = () => {
    const when = result.at ? new Date(result.at).toLocaleDateString("en-US", { timeZone: "America/Phoenix" }) : "";
    onPlace(shapes, [`Measured with camera${when ? ` ${when}` : ""}${result.lidar ? " (iPad/iPhone Pro)" : ""}`, k ? `one side taped at ${fmtFt(taped)}` : "no side taped"].join(", "));
  };

  return <>
    <Preview shapes={shapes} sides={straightSides(shapes)} pick={pick} onPick={setPick} />
    <ul className="space-y-2">{shapes.map((s, i) => (
      <li key={i} className="rounded-xl border border-slate-200 p-3 text-sm" data-testid="camera-shape">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <span className="h-3 w-3 rounded-full" style={{ background: color(i) }} aria-hidden /><span className="flex-1">{s.name}</span>
          <span className="tabular-nums">{s.closed ? `${Math.round(areaFt(s.points)).toLocaleString()} sq ft` : fmtFt(pathFt(s.points, false))}</span></div>
        {s.closed && (i === 0 || s.grade) && <p className={`mt-1 ${s.grade ? GRADE[s.grade] : "text-slate-500"}`}>
          {s.closeFt === null ? "First corner wasn't checked at the end." : `Closed within ${s.closeFt < 11.5 / 12 ? `${Math.round(s.closeFt * 12)} in` : fmtFt(s.closeFt)}.${s.grade === "poor" ? " That's too far off. Measure it again." : s.grade === "fair" ? " Tape a side to be sure." : ""}`}</p>}
      </li>))}</ul>
    {result.trackingLosses > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">The camera lost its place {result.trackingLosses === 1 ? "once" : `${result.trackingLosses} times`} during this walk. Tape a side and check it.</p>}

    {side && <div className="space-y-2 rounded-xl bg-slate-50 p-3">
      <p className="text-sm font-semibold text-slate-900">Fix the scale with a tape measure</p>
      <p className="text-xs text-slate-600">Tape one long side and type it here. The camera can be a little big or small everywhere, and the first-corner check can&apos;t catch that.</p>
      <select value={pick} onChange={(e) => setPick(Number(e.target.value))} className={input} aria-label="Side you taped">
        {sides.map((s, i) => <option key={i} value={i}>Side {i + 1} · {plan[s.shape].name} · camera says {fmtFt(s.ft)}</option>)}</select>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-medium text-slate-500">Feet<input value={ft} onChange={(e) => setFt(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={`mt-1 ${input}`} data-testid="tape-ft" /></label>
        <label className="text-xs font-medium text-slate-500">Inches<input value={inch} onChange={(e) => setInch(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={`mt-1 ${input}`} data-testid="tape-in" /></label>
      </div>
      {typed && (k
        ? <p className="text-sm text-slate-700" data-testid="tape-note">{Math.abs(k - 1) < 0.0005 ? "The camera matched the tape." : `The camera was ${(Math.abs(1 / k - 1) * 100).toFixed(1)}% too ${k < 1 ? "big" : "small"}. Everything is fixed to match.`}</p>
        : <p className="text-sm text-red-700" data-testid="tape-note">That&apos;s too far from the camera&apos;s {fmtFt(side.ft)}. Check you picked the same side.</p>)}
    </div>}

    <button onClick={place} disabled={typed && !k} className={`${button} bg-violet-700 text-white`} data-testid="camera-place">{typed ? "Place it on the drawing" : "Place it without taping"}</button>
    <div className="grid grid-cols-2 gap-2">
      <button onClick={onAgain} className={`${button} border border-slate-300 !text-sm text-slate-800`}>Measure again</button>
      <details className="confirm-pop">
        <summary className={`${button} cursor-pointer list-none border border-red-200 !text-sm text-red-700`}>Throw away</summary>
        <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
          <p className="font-semibold text-slate-900">Throw away this measurement?</p>
          <button onClick={onDiscard} className={`${button} bg-red-600 text-white`}>Yes, throw it away</button>
        </div>
      </details>
    </div>
  </>;
}

/** The outlines from above with every side numbered; tap a number to pick the taped side. */
function Preview({ shapes, sides, pick, onPick }: { shapes: PlanShape[]; sides: ReturnType<typeof straightSides>; pick: number; onPick: (i: number) => void }) {
  const all = shapes.flatMap((s) => s.points), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), W = 320, H = 230, m = 24;
  const s = Math.min((W - 2 * m) / Math.max(x1 - x0, 1), (H - 2 * m) / Math.max(y1 - y0, 1));
  const at = ([x, y]: [number, number]) => [W / 2 + (x - (x0 + x1) / 2) * s, H / 2 - (y - (y0 + y1) / 2) * s];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl border border-slate-200 bg-white" role="img" aria-label="What was measured, from above">
      {shapes.map((q, i) => <path key={i} d={`M${q.points.map((p) => at(p).join(",")).join("L")}${q.closed ? "Z" : ""}`} fill={q.closed ? color(i) : "none"} fillOpacity={0.12} stroke={color(i)} strokeWidth={2} />)}
      {sides.map((q, i) => {
        const [ax, ay] = at(q.a), [bx, by] = at(q.b), on = i === pick;
        return <g key={i} onClick={() => onPick(i)} className="cursor-pointer">
          {on && <path d={`M${ax},${ay}L${bx},${by}`} stroke="#6d28d9" strokeWidth={5} strokeLinecap="round" />}
          <circle cx={(ax + bx) / 2} cy={(ay + by) / 2} r={16} fill="transparent" />
          <circle cx={(ax + bx) / 2} cy={(ay + by) / 2} r={9} fill={on ? "#6d28d9" : "#fff"} stroke={on ? "#6d28d9" : "#94a3b8"} />
          <text x={(ax + bx) / 2} y={(ay + by) / 2 + 3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill={on ? "#fff" : "#334155"}>{i + 1}</text>
        </g>;
      })}
    </svg>);
}
