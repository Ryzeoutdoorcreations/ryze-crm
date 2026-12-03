"use client";
import { useRef, useState } from "react";
import {
  DEPTH, faceFinish, ft, islandLength, islandOutline, islandRuns, legLength, legOuterKey, pitFoot, toYard,
  type Accessory, type BbqDesign, type Pt,
} from "@/lib/bbq-design";

export type PlanPick = { kind: "island" | "pit"; index: number } | null;

/**
 * Looking down on the outdoor kitchen: each island's outline (stucco sides tan, stacked stone sides brown and thick),
 * bar seating, the appliances and doors (numbered, matching the list), and the fire pits. In the designer the rep drags an
 * island or fire pit to move it (½ ft steps); on the crew's work order it's read-only with the sizes written on.
 */
export function BbqPlan({ design, accessories, pick, onPick, onMoveObject, numbers, className }: {
  design: BbqDesign; accessories: Accessory[]; pick?: PlanPick; onPick?: (p: PlanPick) => void;
  onMoveObject?: (kind: "island" | "pit", index: number, x: number, z: number) => void;
  /** Item uid → number shown on the plan (work order list). */
  numbers?: Map<string, number>;
  className?: string;
}) {
  const acc = new Map(accessories.map((a) => [a.id, a]));
  const pts: Pt[] = [];
  design.islands.forEach((i) => islandOutline(i).forEach((e) => pts.push(toYard(i, e.a))));
  design.firepits.forEach((p) => { const f = pitFoot(p); pts.push({ x: p.x - f.w / 2 - 1, z: p.z - f.d / 2 - 1 }, { x: p.x + f.w / 2 + 1, z: p.z + f.d / 2 + 1 }); });
  if (!pts.length) pts.push({ x: -5, z: -3 }, { x: 5, z: 3 });
  const pad = 3.2;
  const minX = Math.min(...pts.map((p) => p.x)) - pad, maxX = Math.max(...pts.map((p) => p.x)) + pad;
  const minZ = Math.min(...pts.map((p) => p.z)) - pad, maxZ = Math.max(...pts.map((p) => p.z)) + pad;
  const vbW = maxX - minX, vbH = maxZ - minZ;
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ kind: "island" | "pit"; index: number; dx: number; dz: number; moved: boolean } | null>(null);
  const toPlan = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: minX + ((e.clientX - r.left) / r.width) * vbW, z: minZ + ((e.clientY - r.top) / r.height) * vbH }; };
  const pl = (p: Pt) => `${p.x},${p.z}`;
  const fs = Math.max(0.55, Math.min(1.1, vbW / 26));

  const start = (e: React.PointerEvent, kind: "island" | "pit", index: number) => {
    if (!onPick && !onMoveObject) return;
    e.stopPropagation();
    onPick?.({ kind, index });
    if (!onMoveObject) return;
    const p = toPlan(e), o = kind === "island" ? design.islands[index] : design.firepits[index];
    setDrag({ kind, index, dx: o.x - p.x, dz: o.z - p.z, moved: false });
    svg.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    if (!drag || !onMoveObject) return;
    const p = toPlan(e);
    onMoveObject(drag.kind, drag.index, Math.round((p.x + drag.dx) * 2) / 2, Math.round((p.z + drag.dz) * 2) / 2);
  };

  let n = 0;
  return (
    <svg ref={svg} viewBox={`${minX} ${minZ} ${vbW} ${vbH}`} className={className} onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}
      onPointerDown={() => onPick?.(null)} style={{ background: "#efe9df" }} role="img" aria-label="Top-down plan of the outdoor kitchen">
      {/* 1 ft grid */}
      <g stroke="#d9d0c2" strokeWidth={0.03}>
        {Array.from({ length: Math.ceil(vbW) + 1 }, (_, k) => Math.floor(minX) + k).map((x) => <line key={`x${x}`} x1={x} y1={minZ} x2={x} y2={maxZ} strokeWidth={x % 5 === 0 ? 0.06 : 0.025} />)}
        {Array.from({ length: Math.ceil(vbH) + 1 }, (_, k) => Math.floor(minZ) + k).map((z) => <line key={`z${z}`} x1={minX} y1={z} x2={maxX} y2={z} strokeWidth={z % 5 === 0 ? 0.06 : 0.025} />)}
      </g>
      {design.islands.map((isl, i) => {
        const edges = islandOutline(isl);
        const on = pick?.kind === "island" && pick.index === i;
        const barKeys = new Set([isl.bar ? "back" : "", isl.shape === "L" && isl.barLeg ? legOuterKey(isl) : ""]);
        const c = toYard(isl, { x: 0, z: 0 });
        return (
          <g key={`i${i}`} onPointerDown={(e) => start(e, "island", i)} style={{ cursor: onMoveObject ? "grab" : undefined }}>
            <polygon points={edges.map((e) => pl(toYard(isl, e.a))).join(" ")} fill={on ? "#ede9fe" : "#f8f6f2"} stroke="none" />
            {edges.map((e) => {
              const a = toYard(isl, e.a), b = toYard(isl, e.b), stone = faceFinish(isl, e.key) === "stone";
              return <line key={e.key} x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke={stone ? "#6b5a48" : "#c8b28f"} strokeWidth={stone ? 0.32 : 0.16} strokeLinecap="square" strokeDasharray={stone ? "0.5 0.12" : undefined} />;
            })}
            {edges.filter((e) => barKeys.has(e.key)).map((e) => {
              const nS = Math.max(1, Math.floor(e.len / 2.1));
              return Array.from({ length: nS }, (_, k) => {
                const t = (k + 0.5) / nS, p = toYard(isl, { x: e.a.x + (e.b.x - e.a.x) * t + e.out.x * 1.55, z: e.a.z + (e.b.z - e.a.z) * t + e.out.z * 1.55 });
                return <circle key={`${e.key}${k}`} cx={p.x} cy={p.z} r={0.55} fill="#8a6b52" opacity={0.75} />;
              }).concat(<line key={`bar${e.key}`} x1={toYard(isl, { x: e.a.x + e.out.x * 0.5, z: e.a.z + e.out.z * 0.5 }).x} y1={toYard(isl, { x: e.a.x + e.out.x * 0.5, z: e.a.z + e.out.z * 0.5 }).z}
                x2={toYard(isl, { x: e.b.x + e.out.x * 0.5, z: e.b.z + e.out.z * 0.5 }).x} y2={toYard(isl, { x: e.b.x + e.out.x * 0.5, z: e.b.z + e.out.z * 0.5 }).z} stroke="#9ca3af" strokeWidth={0.5} opacity={0.6} />);
            })}
            {/* items */}
            {design.items.filter((p) => p.island === i).map((p) => {
              const a = acc.get(p.productId); if (!a || a.mount === "none") return null;
              const R = islandRuns(isl).find((r) => r.run === p.run) ?? islandRuns(isl)[0];
              const deep = a.mount === "top" ? 1.9 : 0.35;
              const s0 = p.at - a.w / 2, s1 = p.at + a.w / 2;
              const corner = (s: number, d: number) => toYard(isl, { x: R.start.x + R.dir.x * s - R.normal.x * d, z: R.start.z + R.dir.z * s - R.normal.z * d });
              const poly = [corner(s0, 0.05), corner(s1, 0.05), corner(s1, deep), corner(s0, deep)];
              const mid = corner(p.at, deep / 2 + (a.mount === "top" ? 0 : 0.6));
              const num = numbers?.get(p.uid) ?? ++n;
              return (
                <g key={p.uid}>
                  <polygon points={poly.map(pl).join(" ")} fill={a.mount === "top" ? "#9ca3af" : "#cbd5e1"} stroke="#475569" strokeWidth={0.05} />
                  <text x={mid.x} y={mid.z} fontSize={fs * 0.75} textAnchor="middle" dominantBaseline="central" fontWeight={700} fill="#0f172a">{num}</text>
                </g>);
            })}
            <text x={c.x} y={c.z - (isl.shape === "L" ? 0 : 0)} fontSize={fs} textAnchor="middle" dominantBaseline="central" fill="#334155" fontWeight={600} pointerEvents="none">
              {design.islands.length > 1 ? `#${i + 1} · ` : ""}{isl.shape === "L" ? `${ft(islandLength(isl))} × ${ft(legLength(isl))}` : `${ft(islandLength(isl))} × ${ft(DEPTH)}`}</text>
            {/* cook side arrow */}
            {(() => { const a = toYard(isl, { x: 0, z: DEPTH / 2 + 0.4 }), b = toYard(isl, { x: 0, z: DEPTH / 2 + 1.5 }); return <line x1={b.x} y1={b.z} x2={a.x} y2={a.z} stroke="#7c3aed" strokeWidth={0.12} markerEnd="url(#arr)" />; })()}
          </g>);
      })}
      {design.firepits.map((p, i) => {
        const f = pitFoot(p), on = pick?.kind === "pit" && pick.index === i;
        const stroke = p.finish === "stone" ? "#6b5a48" : "#c8b28f";
        return (
          <g key={`p${i}`} onPointerDown={(e) => start(e, "pit", i)} transform={`translate(${p.x} ${p.z}) rotate(${-p.rot})`} style={{ cursor: onMoveObject ? "grab" : undefined }}>
            <rect x={-f.w / 2} y={-f.d / 2} width={f.w} height={f.d} fill={on ? "#ede9fe" : "#f8f6f2"} stroke={stroke} strokeWidth={p.finish === "stone" ? 0.32 : 0.16} strokeDasharray={p.finish === "stone" ? "0.5 0.12" : undefined} />
            <rect x={-f.w / 2 + 0.55} y={-f.d / 2 + 0.55} width={Math.max(0.2, f.w - 1.1)} height={Math.max(0.2, f.d - 1.1)} fill={p.fuel ? "#f97316" : "#57534e"} opacity={0.8} />
            <text y={f.d / 2 + fs * 0.9} fontSize={fs * 0.85} textAnchor="middle" fill="#334155" fontWeight={600} transform={`rotate(${p.rot})`}>🔥 {ft(f.w)} × {ft(f.d)}</text>
          </g>);
      })}
      <defs><marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed" /></marker></defs>
    </svg>
  );
}
