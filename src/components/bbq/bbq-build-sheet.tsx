"use client";
import { useRef, type ReactNode } from "react";
import {
  BAR_H, COUNTER_H, TOP_T, faceFinish, frontSpan, ft, islandOutline, islandRuns, runStart, runWords, legOuterKey, pitFoot, shortName,
  type Accessory, type BbqDesign, type Island, type Pt,
} from "@/lib/bbq-design";

/*
 * The builder's drawing (David 2026-12-03): every island from above with the length of each side, then each cook-side run
 * face-on with the countertop cutouts and doors drawn to scale and measured from the end, then the fire pits, then a
 * numbered list. Drawn in feet (1 SVG unit = 1 ft) so everything is to scale. "Save picture" turns it into a PNG.
 */

const INK = "#0f172a", DIM = "#1d4ed8", MUTED = "#64748b", STONE = "#7c5f45";
const FS = 0.34; // text size, ft
const r4 = (n: number) => Math.round(n * 48) / 48; // nearest ¼″
const inch = (n: number) => { const i = Math.round(n * 12 * 4) / 4; return `${i}″`; };
/** Feet and inches, or just inches under a foot. */
const fmtLen = (n: number) => (n < 1 - 1e-9 ? inch(n) : ft(r4(n)));
/** Text size that fits `chars` characters into `room` ft. */
const fit = (room: number, chars: number, max: number) => Math.max(0.16, Math.min(max, room / (chars * 0.56)));

/** A measurement line from a to b with end ticks and the length written beside it (`side` = which way the text sits). */
function Dim({ a, b, label, side = -1 }: { a: Pt; b: Pt; label?: string; side?: 1 | -1 }) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  if (len < 0.05) return null;
  const ux = dx / len, uz = dz / len, nx = -uz, nz = ux, t = 0.14;
  const mid = { x: (a.x + b.x) / 2 + nx * side * (FS * 0.75), z: (a.z + b.z) / 2 + nz * side * (FS * 0.75) };
  let ang = (Math.atan2(dz, dx) * 180) / Math.PI; if (ang > 90 || ang < -90) ang += 180;
  return (
    <g>
      <line x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke={DIM} strokeWidth={0.025} />
      {[a, b].map((p, k) => <line key={k} x1={p.x - nx * t} y1={p.z - nz * t} x2={p.x + nx * t} y2={p.z + nz * t} stroke={DIM} strokeWidth={0.03} />)}
      {[a, b].map((p, k) => <line key={`d${k}`} x1={p.x - (ux + nx) * 0.08} y1={p.z - (uz + nz) * 0.08} x2={p.x + (ux + nx) * 0.08} y2={p.z + (uz + nz) * 0.08} stroke={DIM} strokeWidth={0.03} />)}
      <text x={mid.x} y={mid.z} fontSize={FS * (len < 1 ? 0.8 : 1)} fill={DIM} fontWeight={600} textAnchor="middle" dominantBaseline="central" transform={`rotate(${ang} ${mid.x} ${mid.z})`}>{label ?? fmtLen(len)}</text>
    </g>
  );
}

type Section = { h: number; w: number; draw: (ox: number, oy: number) => ReactNode };

function islandPlan(isl: Island, n: number, d: BbqDesign, acc: Map<string, Accessory>, num: Map<string, number>, multi: boolean): Section {
  const edges = islandOutline(isl);
  const xs = edges.map((e) => e.a.x), zs = edges.map((e) => e.a.z);
  const bar = new Set([isl.bar ? "back" : "", isl.shape === "L" && isl.barLeg ? legOuterKey(isl) : ""]);
  const pad = 1.9, head = 0.9;
  const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad, minZ = Math.min(...zs) - pad - (bar.has("back") ? 0.9 : 0), maxZ = Math.max(...zs) + pad;
  const runs = islandRuns(isl);
  return {
    w: maxX - minX, h: maxZ - minZ + head,
    draw: (ox, oy) => {
      const T = (p: Pt) => ({ x: ox + p.x - minX, z: oy + head + p.z - minZ });
      return (
        <g key={`plan${n}`}>
          <text x={ox} y={oy + 0.45} fontSize={FS * 1.3} fontWeight={700} fill={INK}>{multi ? `Island ${n + 1} · ` : "Island · "}top view</text>
          <text x={ox} y={oy + 0.85} fontSize={FS * 0.8} fill={MUTED}>Cook side at the bottom. Brown sides = stacked stone. {isl.bar || isl.barLeg ? `Dashed = raised bar top (${inch(BAR_H)} high).` : ""}</text>
          <polygon points={edges.map((e) => { const p = T(e.a); return `${p.x},${p.z}`; }).join(" ")} fill="#f8fafc" stroke={INK} strokeWidth={0.04} />
          {edges.map((e) => {
            const a = T(e.a), b = T(e.b), stone = faceFinish(isl, e.key) === "stone";
            const o = 0.75 + (bar.has(e.key) ? 0.95 : 0);
            return (
              <g key={e.key}>
                {stone && <line x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke={STONE} strokeWidth={0.2} />}
                {bar.has(e.key) && <line x1={a.x + e.out.x * 0.85} y1={a.z + e.out.z * 0.85} x2={b.x + e.out.x * 0.85} y2={b.z + e.out.z * 0.85} stroke={INK} strokeWidth={0.035} strokeDasharray="0.2 0.12" />}
                <Dim a={{ x: a.x + e.out.x * o, z: a.z + e.out.z * o }} b={{ x: b.x + e.out.x * o, z: b.z + e.out.z * o }} side={(e.out.x + e.out.z > 0 ? 1 : -1) as 1 | -1} />
              </g>);
          })}
          {d.items.filter((p) => p.island === n).map((p) => {
            const a = acc.get(p.productId); if (!a || a.mount === "none") return null;
            const R = runs.find((r) => r.run === p.run) ?? runs[0];
            const deep = a.mount === "top" ? 1.9 : 0.3;
            const c = (s: number, dd: number) => T({ x: R.start.x + R.dir.x * s - R.normal.x * dd, z: R.start.z + R.dir.z * s - R.normal.z * dd });
            const poly = [c(p.at - a.w / 2, 0.04), c(p.at + a.w / 2, 0.04), c(p.at + a.w / 2, deep), c(p.at - a.w / 2, deep)];
            const m = c(p.at, a.mount === "top" ? deep / 2 : deep + FS * 0.8);
            return (
              <g key={p.uid}>
                <polygon points={poly.map((q) => `${q.x},${q.z}`).join(" ")} fill={a.mount === "top" ? "#cbd5e1" : "#e2e8f0"} stroke={INK} strokeWidth={0.025} />
                <text x={m.x} y={m.z} fontSize={FS} fontWeight={700} fill={INK} textAnchor="middle" dominantBaseline="central">{num.get(p.uid)}</text>
              </g>);
          })}
        </g>
      );
    },
  };
}

function runElevation(isl: Island, n: number, run: ReturnType<typeof islandRuns>[number], d: BbqDesign, acc: Map<string, Accessory>, num: Map<string, number>, multi: boolean): Section | null {
  const items = d.items.filter((p) => p.island === n && p.run === run.run).map((p) => ({ p, a: acc.get(p.productId)! })).filter((x) => x.a && x.a.mount !== "none");
  if (!items.length && run.run !== "main") return null;
  const L = run.length, head = 1.3, above = 1.2, below = 2.0, padX = 1.6;
  const startName = runStart(isl, run.run).replace(/^the |^its /, "");
  return {
    w: L + padX * 2, h: head + above + COUNTER_H + below,
    draw: (ox, oy) => {
      const gx = (x: number) => ox + padX + x, gy = (y: number) => oy + head + above + COUNTER_H - y; // y = height off the ground, ft
      const edges = [...new Set([0, L, ...items.flatMap(({ p, a }) => [r4(p.at - a.w / 2), r4(p.at + a.w / 2)])])].sort((a, b) => a - b);
      return (
        <g key={`el${n}${run.run}`}>
          <text x={ox} y={oy + 0.45} fontSize={FS * 1.3} fontWeight={700} fill={INK}>{multi ? `Island ${n + 1} · ` : ""}{run.run === "main" ? "cook side" : runWords(isl, run.run)}, face-on</text>
          <text x={ox} y={oy + 0.85} fontSize={FS * 0.8} fill={MUTED}>Measured from the {startName} (on the left here). Countertop {inch(COUNTER_H)} high; grill and other countertop cutouts shown dashed above.</text>
          {/* body + countertop */}
          <rect x={gx(0)} y={gy(COUNTER_H)} width={L} height={COUNTER_H} fill="#f8fafc" stroke={INK} strokeWidth={0.04} />
          <rect x={gx(-0.125)} y={gy(COUNTER_H)} width={L + 0.25} height={TOP_T} fill="#e2e8f0" stroke={INK} strokeWidth={0.03} />
          <line x1={gx(-1)} y1={gy(0)} x2={gx(L + 1)} y2={gy(0)} stroke={MUTED} strokeWidth={0.03} />
          {items.map(({ p, a }) => {
            const x0 = p.at - a.w / 2;
            if (a.mount === "top") {
              const h = Math.max(0.35, a.h);
              return (
                <g key={p.uid}>
                  <rect x={gx(x0)} y={gy(COUNTER_H + h)} width={a.w} height={h} fill="none" stroke={INK} strokeWidth={0.03} strokeDasharray="0.15 0.1" />
                  <text x={gx(p.at)} y={gy(COUNTER_H + h / 2)} fontSize={fit(a.w - 0.1, `${num.get(p.uid)} · cutout ${inch(a.w)}`.length, FS)} fontWeight={700} fill={INK} textAnchor="middle" dominantBaseline="central">{num.get(p.uid)} · cutout {inch(a.w)}</text>
                </g>);
            }
            const s = frontSpan(d, acc, p);
            return (
              <g key={p.uid}>
                <rect x={gx(x0)} y={gy(s.top)} width={a.w} height={s.top - s.bottom} fill="#e2e8f0" stroke={INK} strokeWidth={0.03} />
                <text x={gx(p.at)} y={gy(s.top) + FS * 1.1} fontSize={FS} fontWeight={700} fill={INK} textAnchor="middle">{num.get(p.uid)}</text>
                <text x={gx(p.at)} y={gy((s.top + s.bottom) / 2) + FS * 0.3} fontSize={fit(a.w - 0.1, `${inch(a.w)} × ${inch(s.top - s.bottom)}`.length, FS * 0.85)} fill={INK} textAnchor="middle">{inch(a.w)} × {inch(s.top - s.bottom)}</text>
                <Dim a={{ x: gx(p.at + a.w / 2 - 0.25), z: gy(0) }} b={{ x: gx(p.at + a.w / 2 - 0.25), z: gy(s.bottom) }} label={inch(s.bottom)} side={1} />
              </g>);
          })}
          {/* counter height */}
          <Dim a={{ x: gx(-0.7), z: gy(0) }} b={{ x: gx(-0.7), z: gy(COUNTER_H) }} side={-1} label={inch(COUNTER_H)} />
          {/* running measurements along the bottom, then the overall length */}
          {edges.slice(1).map((e, k) => <Dim key={k} a={{ x: gx(edges[k]), z: gy(0) + 0.6 }} b={{ x: gx(e), z: gy(0) + 0.6 }} side={1} />)}
          <Dim a={{ x: gx(0), z: gy(0) + 1.45 }} b={{ x: gx(L), z: gy(0) + 1.45 }} side={1} label={`${ft(r4(L))} overall`} />
        </g>
      );
    },
  };
}

function pitsSection(d: BbqDesign): Section | null {
  if (!d.firepits.length) return null;
  const sizes = d.firepits.map((p) => pitFoot(p));
  const gap = 2.2, head = 1.3;
  const w = sizes.reduce((s, f) => s + f.w + gap, gap), h = head + Math.max(...sizes.map((f) => f.d)) + 2.4;
  return {
    w, h,
    draw: (ox, oy) => {
      let x = ox + gap;
      return (
        <g key="pits">
          <text x={ox} y={oy + 0.45} fontSize={FS * 1.3} fontWeight={700} fill={INK}>Fire pit{d.firepits.length > 1 ? "s" : ""} · top view</text>
          {d.firepits.map((p, k) => {
            const f = sizes[k], x0 = x, y0 = oy + head + 0.6; x += f.w + gap;
            return (
              <g key={k}>
                <rect x={x0} y={y0} width={f.w} height={f.d} fill="#f8fafc" stroke={p.finish === "stone" ? STONE : INK} strokeWidth={p.finish === "stone" ? 0.15 : 0.04} />
                <rect x={x0 + 0.5} y={y0 + 0.5} width={Math.max(0.2, f.w - 1)} height={Math.max(0.2, f.d - 1)} fill="none" stroke={MUTED} strokeWidth={0.025} strokeDasharray="0.12 0.08" />
                <Dim a={{ x: x0, z: y0 - 0.45 }} b={{ x: x0 + f.w, z: y0 - 0.45 }} side={-1} />
                <Dim a={{ x: x0 + f.w + 0.45, z: y0 }} b={{ x: x0 + f.w + 0.45, z: y0 + f.d }} side={1} />
                <text x={x0} y={y0 + f.d + 0.6} fontSize={FS * 0.85} fill={INK}>{d.firepits.length > 1 ? `#${k + 1} · ` : ""}{inch(p.height)} tall · {p.finish === "stone" ? "stacked stone" : "stucco"} · {p.fuel === "gas" ? "gas burner" : p.fuel === "wood" ? "wood burning" : "fuel not picked"}</text>
              </g>);
          })}
        </g>
      );
    },
  };
}

export function BbqBuildSheet({ design, accessories, title, className }: { design: BbqDesign; accessories: Accessory[]; title: string; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const acc = new Map(accessories.map((a) => [a.id, a]));
  const placed = design.items.filter((p) => { const a = acc.get(p.productId); return a && a.mount !== "none" && design.islands[p.island]; });
  const num = new Map(placed.map((p, k) => [p.uid, k + 1]));
  const multi = design.islands.length > 1;
  const sections: Section[] = [];
  design.islands.forEach((isl, n) => {
    sections.push(islandPlan(isl, n, design, acc, num, multi));
    for (const r of islandRuns(isl)) { const s = runElevation(isl, n, r, design, acc, num, multi); if (s) sections.push(s); }
  });
  const pits = pitsSection(design); if (pits) sections.push(pits);
  // Numbered list of everything placed, with the measurements a builder needs.
  const lines = placed.map((p) => {
    const a = acc.get(p.productId)!, isl = design.islands[p.island];
    const from = `${runWords(isl, p.run)}'s ${runStart(isl, p.run).replace(/^the |^its /, "")}`;
    const size = a.mount === "front" ? (() => { const s = frontSpan(design, acc, p); return `${inch(a.w)} wide × ${inch(s.top - s.bottom)} tall, bottom ${inch(s.bottom)} off the ground`; })() : `${inch(a.w)} wide countertop cutout`;
    return `${num.get(p.uid)}. ${shortName(a.name)}${multi ? ` (island ${p.island + 1})` : ""}: ${size}. On the ${runWords(isl, p.run)}. Left edge ${fmtLen(p.at - a.w / 2)} from the ${from} (center ${fmtLen(p.at)}).`;
  });
  const extras = design.items.map((p) => acc.get(p.productId)).filter((a): a is Accessory => !!a && a.mount === "none").map((a) => shortName(a.name));
  if (extras.length) lines.push(`Also: ${extras.join(", ")}.`);
  if (design.gas) lines.push(`Gas: ${design.gas === "natural" ? "natural gas" : "propane"}${design.gasLine ? ", gas line run by Ryze" : ""}.`);
  if (design.notes) lines.push(`Notes: ${design.notes}`);
  const W = Math.max(14, ...sections.map((s) => s.w)) + 1;
  // Wrap the list to the drawing's width (about 0.5 × text size per character).
  const maxChars = Math.max(40, Math.floor((W - 1) / (FS * 0.9 * 0.5)));
  const wrapped = lines.flatMap((l) => {
    const out: string[] = []; let cur = "";
    for (const w of l.split(" ")) { if ((cur + " " + w).trim().length > maxChars && cur) { out.push(cur); cur = `    ${w}`; } else cur = cur ? `${cur} ${w}` : w; }
    return [...out, cur];
  });
  const listH = 1.2 + wrapped.length * 0.55 + 0.6;
  let y = 1.6;
  const drawn = sections.map((s) => { const g = s.draw(0.5, y); y += s.h + 0.6; return g; });
  const H = y + listH;

  const savePng = async () => {
    const svg = ref.current; if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    await img.decode();
    const pxW = 2000, pxH = Math.round((pxW * H) / W);
    const c = document.createElement("canvas"); c.width = pxW; c.height = pxH;
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, pxW, pxH); g.drawImage(img, 0, 0, pxW, pxH);
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${title.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "bbq"}-builder-drawing.png`; a.click();
  };

  if (!design.islands.length && !design.firepits.length) return <p className="text-sm text-slate-500">Nothing to draw yet.</p>;
  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap gap-2 print:hidden">
        <button type="button" onClick={savePng} className="min-h-11 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white active:bg-violet-800">⬇ Save picture</button>
        <button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl border border-violet-300 px-4 text-sm font-semibold text-violet-800">Print</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full min-w-[640px]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }} role="img" aria-label="Builder drawing with measurements">
          <rect x={0} y={0} width={W} height={H} fill="#fff" />
          <text x={0.5} y={0.7} fontSize={FS * 1.6} fontWeight={700} fill={INK}>{title}</text>
          <text x={0.5} y={1.2} fontSize={FS * 0.85} fill={MUTED}>Builder drawing · drawn to scale · confirm on site before cutting</text>
          {drawn}
          <g>
            <text x={0.5} y={y + 0.4} fontSize={FS * 1.3} fontWeight={700} fill={INK}>Items</text>
            {wrapped.map((l, k) => <text key={k} x={0.5} y={y + 1.0 + k * 0.55} fontSize={FS * 0.9} fill={INK} xmlSpace="preserve">{l}</text>)}
          </g>
        </svg>
      </div>
    </div>
  );
}


