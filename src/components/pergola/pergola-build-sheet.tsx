"use client";
import { useRef, type ReactNode } from "react";
import {
  NONE, POST_EDGE, PREVIEW_SIZE, SIDE_LABEL, WALL_LABEL, dropWords, ft, lightKind, postLayout, privacyArea, privacyLayout, sideWall,
  type PergolaDesign,
} from "@/lib/pergola-design";
import type { Palette } from "./pergola-3d";

/*
 * The pergola installer's plan (David 2026-12-03): every measurement and every pick on one to-scale sheet.
 * Top view (roof, beams, posts measured from the left end, fans and lights measured from the front-left corner, house
 * walls, privacy walls), the front and side face-on with heights and privacy wall drops, then the selections list.
 * Drawn in feet (1 SVG unit = 1 ft). "Save picture" turns it into a PNG; Print gives a PDF.
 */

const INK = "#0f172a", DIM = "#1d4ed8", MUTED = "#64748b", WOOD = "#92400e", HOUSE = "#e7dfd2";
const FS = 0.34;
const half = (n: number) => Math.round(n * 2) / 2;
type Pt = { x: number; y: number };

/** A measurement line from a to b with end ticks and the length written beside it. */
function Dim({ a, b, label, side = -1, size = 1 }: { a: Pt; b: Pt; label: string; side?: 1 | -1; size?: number }) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  if (len < 0.05) return null;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, t = 0.14;
  const mid = { x: (a.x + b.x) / 2 + nx * side * FS * 0.75 * size, y: (a.y + b.y) / 2 + ny * side * FS * 0.75 * size };
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang > 90 || ang < -90) ang += 180;
  return (
    <g>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={DIM} strokeWidth={0.025} />
      {[a, b].map((p, k) => <line key={k} x1={p.x - nx * t} y1={p.y - ny * t} x2={p.x + nx * t} y2={p.y + ny * t} stroke={DIM} strokeWidth={0.03} />)}
      {[a, b].map((p, k) => <line key={`d${k}`} x1={p.x - (ux + nx) * 0.08} y1={p.y - (uy + ny) * 0.08} x2={p.x + (ux + nx) * 0.08} y2={p.y + (uy + ny) * 0.08} stroke={DIM} strokeWidth={0.03} />)}
      <text x={mid.x} y={mid.y} fontSize={FS * size * (len < 1.2 ? 0.8 : 1)} fill={DIM} fontWeight={600} textAnchor="middle" dominantBaseline="central" transform={`rotate(${ang} ${mid.x} ${mid.y})`}>{label}</text>
    </g>
  );
}

type Section = { h: number; w: number; draw: (ox: number, oy: number) => ReactNode };

/** Top view. y grows toward the front, like the plan in the designer (front at the bottom). */
function topView(d: PergolaDesign): Section {
  const W = d.width ?? PREVIEW_SIZE.width, D = d.depth ?? PREVIEW_SIZE.depth;
  const attached = d.mount === "attached", side = sideWall(d);
  const posts = postLayout(d);
  const front = posts.filter((p) => p.row === "f"), back = posts.filter((p) => p.row === "b");
  const padL = 2.6, padR = 2.6, padT = attached ? 2.4 : 3.2, padB = 3.4, head = 1.0;
  const fanOn = !!d.fan && d.fan !== NONE, puck = lightKind(d.light) === "puck";
  return {
    w: W + padL + padR, h: D + padT + padB + head,
    draw: (ox, oy) => {
      const X = (x: number) => ox + padL + x, Y = (y: number) => oy + head + padT + y; // y: 0 = back edge, D = front edge
      const fy = D - POST_EDGE, by = POST_EDGE;
      const rafters: number[] = [];
      if (d.top === "solid") rafters.push(0.1, W - 0.1); else for (let x = 0.1; x <= W - 0.09; x += 2) rafters.push(x);
      const spot = (s: { x: number; y: number }) => ({ x: X(s.x * W), y: Y(D - s.y * D) });
      return (
        <g key="top">
          <text x={ox} y={oy + 0.45} fontSize={FS * 1.3} fontWeight={700} fill={INK}>Top view</text>
          <text x={ox} y={oy + 0.85} fontSize={FS * 0.8} fill={MUTED}>Front at the bottom. Posts are measured to their center from the left end of the beam.</text>
          {attached && <rect x={X(-padL + 0.3)} y={Y(-1.2)} width={W + padL + padR - 0.6} height={1.2} fill={HOUSE} />}
          {attached && <text x={X(W / 2)} y={Y(-0.5)} fontSize={FS * 0.85} fill="#57534e" textAnchor="middle" dominantBaseline="central">House wall</text>}
          {side && <rect x={side === "left" ? X(-1.2) : X(W)} y={Y(-1.2)} width={1.2} height={D + 1.2} fill={HOUSE} />}
          {/* roof */}
          <rect x={X(0)} y={Y(0)} width={W} height={D} fill={d.top === "solid" ? "#f1f5f9" : "#fff"} stroke={INK} strokeWidth={0.04} />
          {rafters.map((x) => <line key={x} x1={X(x)} x2={X(x)} y1={Y(0)} y2={Y(D)} stroke="#cbd5e1" strokeWidth={0.06} />)}
          {/* beams */}
          <line x1={X(0)} x2={X(W)} y1={Y(fy)} y2={Y(fy)} stroke="#475569" strokeWidth={0.3} />
          {attached ? <line x1={X(0)} x2={X(W)} y1={Y(0.1)} y2={Y(0.1)} stroke="#475569" strokeWidth={0.15} />
            : <line x1={X(0)} x2={X(W)} y1={Y(by)} y2={Y(by)} stroke="#475569" strokeWidth={0.3} />}
          {side && <line x1={X(side === "left" ? 0.1 : W - 0.1)} x2={X(side === "left" ? 0.1 : W - 0.1)} y1={Y(0)} y2={Y(D)} stroke="#475569" strokeWidth={0.15} />}
          {/* privacy walls */}
          {privacyLayout(d).map((w) => {
            const xs = (w.side === "front" ? front : back).map((p) => p.x);
            const fx = front.map((p) => p.x);
            const sx = fx.length ? (w.side === "left" ? fx[0] : fx[fx.length - 1]) : w.side === "left" ? POST_EDGE : W - POST_EDGE;
            const [x1, x2, y1, y2] = w.side === "front" || w.side === "back" ? [xs[0] ?? 0, xs[xs.length - 1] ?? 0, w.side === "front" ? fy : by, w.side === "front" ? fy : by]
              : [sx, sx, fy, attached ? 0.1 : by];
            return <line key={w.side} x1={X(x1)} x2={X(x2)} y1={Y(y1)} y2={Y(y2)} stroke={WOOD} strokeWidth={0.42} strokeOpacity={0.55} strokeDasharray="0.1 0.12" />;
          })}
          {/* lights then fans, numbered */}
          {puck && d.lights.map((s, i) => { const p = spot(s); return (
            <g key={`l${i}`}><circle cx={p.x} cy={p.y} r={0.32} fill="#fde68a" stroke="#d97706" strokeWidth={0.05} />
              <text x={p.x} y={p.y} fontSize={FS * 0.7} fontWeight={700} fill="#78350f" textAnchor="middle" dominantBaseline="central">L{i + 1}</text></g>); })}
          {fanOn && d.fans.map((s, i) => { const p = spot(s); return (
            <g key={`f${i}`}><circle cx={p.x} cy={p.y} r={1.1} fill="#ede9fe" fillOpacity={0.6} stroke="#7c3aed" strokeWidth={0.05} strokeDasharray="0.2 0.12" />
              <circle cx={p.x} cy={p.y} r={0.38} fill="#4c1d95" />
              <text x={p.x} y={p.y} fontSize={FS * 0.7} fontWeight={700} fill="#fff" textAnchor="middle" dominantBaseline="central">F{i + 1}</text></g>); })}
          {/* posts */}
          {posts.map((p) => <rect key={p.id} x={X(p.x) - 0.25} y={Y(p.row === "f" ? fy : by) - 0.25} width={0.5} height={0.5} fill={INK} />)}
          {/* overall size */}
          <Dim a={{ x: X(0), y: Y(D) + 2.6 }} b={{ x: X(W), y: Y(D) + 2.6 }} label={`${ft(W)} overall width`} side={1} />
          <Dim a={{ x: X(side === "left" ? W : 0) + (side === "left" ? 1.9 : -1.9), y: Y(0) }} b={{ x: X(side === "left" ? W : 0) + (side === "left" ? 1.9 : -1.9), y: Y(D) }} label={`${ft(D)} overall depth`} side={side === "left" ? 1 : -1} />
          {/* beam 1 ft in from the front (and back) */}
          <Dim a={{ x: X(side === "right" ? 0 : W) + (side === "right" ? -0.8 : 0.8), y: Y(fy) }} b={{ x: X(side === "right" ? 0 : W) + (side === "right" ? -0.8 : 0.8), y: Y(D) }} label={ft(POST_EDGE)} side={side === "right" ? -1 : 1} size={0.85} />
          {!attached && <Dim a={{ x: X(side === "right" ? 0 : W) + (side === "right" ? -0.8 : 0.8), y: Y(0) }} b={{ x: X(side === "right" ? 0 : W) + (side === "right" ? -0.8 : 0.8), y: Y(by) }} label={ft(POST_EDGE)} side={side === "right" ? -1 : 1} size={0.85} />}
          {/* front posts: chain from the left end */}
          {[0, ...front.map((p) => p.x), W].map((x, i, a) => i === 0 ? null :
            <Dim key={`fd${i}`} a={{ x: X(a[i - 1]), y: Y(D) + 1.2 }} b={{ x: X(x), y: Y(D) + 1.2 }} label={ft(half(x - a[i - 1]))} side={1} size={0.85} />)}
          {front.map((p) => <line key={`fl${p.id}`} x1={X(p.x)} x2={X(p.x)} y1={Y(fy) + 0.3} y2={Y(D) + 1.35} stroke={DIM} strokeWidth={0.015} strokeDasharray="0.08 0.08" />)}
          {!attached && back.length > 0 && [0, ...back.map((p) => p.x), W].map((x, i, a) => i === 0 ? null :
            <Dim key={`bd${i}`} a={{ x: X(a[i - 1]), y: Y(0) - 1.3 }} b={{ x: X(x), y: Y(0) - 1.3 }} label={ft(half(x - a[i - 1]))} side={-1} size={0.85} />)}
          {!attached && back.map((p) => <line key={`bl${p.id}`} x1={X(p.x)} x2={X(p.x)} y1={Y(by) - 0.3} y2={Y(0) - 1.45} stroke={DIM} strokeWidth={0.015} strokeDasharray="0.08 0.08" />)}
          <text x={X(W / 2)} y={Y(D) + 3.4} fontSize={FS * 0.8} fill={MUTED} textAnchor="middle">FRONT</text>
        </g>
      );
    },
  };
}

/** Face-on view of the front (looking from the yard) or the left side. Heights and privacy wall drops. */
function faceView(d: PergolaDesign, which: "front" | "side"): Section {
  const W = d.width ?? PREVIEW_SIZE.width, D = d.depth ?? PREVIEW_SIZE.depth, H = d.height ?? PREVIEW_SIZE.height;
  const attached = d.mount === "attached";
  const len = which === "front" ? W : D;
  const beamH = 0.83, rafterH = 0.5, topT = d.top === "solid" ? 0.25 : 0.17;
  const padL = 2.8, padR = 1.2, padT = 1.4, padB = 1.2, head = 1.0;
  const total = H + beamH + rafterH + topT;
  const posts = postLayout(d);
  // Posts seen in this view: front row (front view); the end posts front and back (side view, left end).
  const xs = which === "front" ? posts.filter((p) => p.row === "f").map((p) => p.x)
    : [...(posts.some((p) => p.row === "f") ? [D - POST_EDGE] : []), ...(!attached && posts.some((p) => p.row === "b") ? [POST_EDGE] : [])].map((y) => D - y);
  const wall = privacyLayout(d).find((w) => w.side === (which === "front" ? "front" : "left"));
  return {
    w: len + padL + padR, h: total + padT + padB + head,
    draw: (ox, oy) => {
      const X = (x: number) => ox + padL + x, Y = (h: number) => oy + head + padT + total - h; // h = height off the ground
      const sorted = [...xs].sort((a, b) => a - b);
      return (
        <g key={which}>
          <text x={ox} y={oy + 0.45} fontSize={FS * 1.3} fontWeight={700} fill={INK}>{which === "front" ? "Front view" : "Left side view"}</text>
          <text x={ox} y={oy + 0.85} fontSize={FS * 0.8} fill={MUTED}>{which === "front" ? "Looking at the front from the yard." : `Looking at the left side; front on the left${attached ? ", house on the right" : ""}.`}</text>
          <line x1={X(-1)} x2={X(len + 1)} y1={Y(0)} y2={Y(0)} stroke={INK} strokeWidth={0.04} />
          {which === "side" && attached && <rect x={X(len)} y={Y(total + 1)} width={0.6} height={total + 1} fill={HOUSE} />}
          {sorted.map((x) => <rect key={x} x={X(x) - 0.25} y={Y(H)} width={0.5} height={H} fill="#f8fafc" stroke={INK} strokeWidth={0.04} />)}
          {/* beam (front view) or beam ends (side view) */}
          {which === "front" ? <rect x={X(0)} y={Y(H + beamH)} width={len} height={beamH} fill="#e2e8f0" stroke={INK} strokeWidth={0.04} />
            : sorted.map((x) => <rect key={`b${x}`} x={X(x) - 0.21} y={Y(H + beamH)} width={0.42} height={beamH} fill="#e2e8f0" stroke={INK} strokeWidth={0.04} />)}
          {/* rafters + top */}
          {which === "front" ? <rect x={X(0)} y={Y(H + beamH + rafterH)} width={len} height={rafterH} fill="#f1f5f9" stroke={INK} strokeWidth={0.03} />
            : <rect x={X(0)} y={Y(H + beamH + rafterH)} width={len} height={rafterH} fill="#f1f5f9" stroke={INK} strokeWidth={0.03} />}
          <rect x={X(-0.05)} y={Y(total)} width={len + 0.1} height={topT} fill={d.top === "solid" ? "#cbd5e1" : "#fff"} stroke={INK} strokeWidth={0.03} strokeDasharray={d.top === "solid" ? undefined : "0.15 0.1"} />
          {/* privacy wall: boards left to right, hanging from the beam down */}
          {wall && (sorted.length > 1 || (which === "side" && attached && sorted.length)) && (() => {
            const drop = Math.min(wall.drop, H), n = Math.max(1, Math.round(drop / 0.5));
            const a = sorted[0] + 0.25, b = which === "side" && attached ? len : sorted[sorted.length - 1] - 0.25;
            return (
              <g>
                {Array.from({ length: n }, (_, k) => <rect key={k} x={X(a)} y={Y(H) + k * 0.5 + 0.02} width={b - a} height={0.44} fill="#fde7c8" stroke={WOOD} strokeWidth={0.02} />)}
                {sorted.slice(1, -1).map((x) => <rect key={`p${x}`} x={X(x) - 0.25} y={Y(H)} width={0.5} height={H} fill="#f8fafc" stroke={INK} strokeWidth={0.04} />)}
                <Dim a={{ x: X(b) + 0.7, y: Y(H) }} b={{ x: X(b) + 0.7, y: Y(H - drop) }} label={`${ft(half(drop))} wall`} side={1} size={0.85} />
              </g>);
          })()}
          {/* heights */}
          <Dim a={{ x: X(0) - 1.0, y: Y(0) }} b={{ x: X(0) - 1.0, y: Y(H) }} label={`${ft(H)} to bottom of beam`} side={-1} />
          <Dim a={{ x: X(0) - 2.1, y: Y(0) }} b={{ x: X(0) - 2.1, y: Y(total) }} label={`about ${ft(half(total))} to top`} side={-1} size={0.85} />
          <Dim a={{ x: X(0), y: Y(0) + 0.7 }} b={{ x: X(len), y: Y(0) + 0.7 }} label={ft(len)} side={1} />
        </g>
      );
    },
  };
}

export function PergolaBuildSheet({ design: d, palette, title, className }: { design: PergolaDesign; palette: Palette; title: string; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const sections = [topView(d), faceView(d, "front"), faceView(d, "side")];
  const fanOn = !!d.fan && d.fan !== NONE, lightOn = !!d.light && d.light !== NONE, puck = lightKind(d.light) === "puck";
  const W = d.width ?? PREVIEW_SIZE.width, D = d.depth ?? PREVIEW_SIZE.depth;
  const at = (s: { x: number; y: number }) => `${ft(half(s.x * W))} from the left edge, ${ft(half(s.y * D))} from the front edge`;
  const posts = postLayout(d);
  // The selections, with a swatch where it's a color.
  const rows: { label: string; value: string; color?: string }[] = [
    { label: "Size", value: d.width && d.depth && d.height ? `${ft(d.width)} wide × ${ft(d.depth)} deep (overall roof), ${ft(d.height)} to the bottom of the beam` : "Not set" },
    { label: "Mount", value: d.mount === "attached" ? `Attached to the house · ${WALL_LABEL[d.wall]}` : "Freestanding" },
    { label: "Top", value: d.top === "solid" ? "Solid (rafters on the two sides only)" : d.top === "lattice" ? "Lattice (rafters every 2′)" : "Not picked" },
    { label: "Posts", value: `${posts.length}: ${posts.map((p) => `${p.row === "f" ? "front" : "back"} ${ft(p.x)}`).join(", ")} (center, from the left end)` },
    { label: "Post color", value: d.postColor ?? "Not picked", color: d.postColor ? palette.post : undefined },
    { label: "Rafter color", value: d.rafterColor ?? "Not picked", color: d.rafterColor ? palette.rafter : undefined },
    ...(d.top !== "lattice" ? [{ label: "Top cover color", value: d.coverColor ?? "Not picked", color: d.coverColor ? palette.cover : undefined },
      { label: "Ceiling color", value: d.ceilingColor ?? "Not picked", color: d.ceilingColor ? palette.ceiling : undefined }] : []),
    { label: "Fan", value: fanOn ? `${d.fans.length} × ${d.fan}. Wiring in the pergola only, not tied into the house.` : d.fan === NONE ? "No fan" : "Not picked" },
    ...(fanOn ? d.fans.map((s, i) => ({ label: `  F${i + 1}`, value: at(s) })) : []),
    { label: "Lights", value: lightOn ? `${puck ? `${d.lights.length} × ` : ""}${d.light}. Wiring in the pergola only, not tied into the house.` : d.light === NONE ? "No lights" : "Not picked" },
    ...(lightOn && puck ? d.lights.map((s, i) => ({ label: `  L${i + 1}`, value: at(s) })) : []),
    ...privacyLayout(d).map((w) => ({ label: "Privacy wall", value: `${SIDE_LABEL[w.side]}: 2×6 boards left to right, post to post, ${dropWords(w, d)}` })),
    ...(privacyLayout(d).length ? [{ label: "", value: `Privacy wall total about ${Math.ceil(privacyArea(d))} sq ft` }] : []),
    ...(d.notes ? [{ label: "Rep's notes", value: d.notes.replace(/\s+/g, " ") }] : []),
  ];
  const Wsheet = Math.max(20, ...sections.map((s) => s.w)) + 1;
  // Long notes wrap at about 95 characters a line.
  const wrap = (t: string) => { const out: string[] = []; let line = ""; for (const w of t.split(" ")) { if ((line + " " + w).length > 95) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w; } if (line) out.push(line); return out; };
  const listLines = rows.flatMap((r) => wrap(r.value).map((v, k) => ({ label: k ? "" : r.label, value: v, color: k ? undefined : r.color })));
  let y = 1.6;
  const drawn = sections.map((s) => { const g = s.draw(0.5, y); y += s.h + 0.5; return g; });
  const listTop = y;
  const H = y + 1.2 + listLines.length * 0.55 + 0.6;

  const savePng = async () => {
    const svg = ref.current; if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    await img.decode();
    const pxW = 2000, pxH = Math.round((pxW * H) / Wsheet);
    const c = document.createElement("canvas"); c.width = pxW; c.height = pxH;
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, pxW, pxH); g.drawImage(img, 0, 0, pxW, pxH);
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${title.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "") || "pergola"}-installer-plan.png`; a.click();
  };

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap gap-2 print:hidden">
        <button type="button" onClick={savePng} className="min-h-11 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white active:bg-violet-800">⬇ Save picture</button>
        <button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl border border-violet-300 px-4 text-sm font-semibold text-violet-800">Print / PDF</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${Wsheet} ${H}`} className="block h-auto w-full min-w-[640px]" style={{ fontFamily: "Arial, Helvetica, sans-serif" }} role="img" aria-label="Pergola installer plan with measurements">
          <rect x={0} y={0} width={Wsheet} height={H} fill="#fff" />
          <text x={0.5} y={0.7} fontSize={FS * 1.6} fontWeight={700} fill={INK}>{title}</text>
          <text x={0.5} y={1.2} fontSize={FS * 0.85} fill={MUTED}>Pergola installer plan · drawn to scale · confirm every measurement on site</text>
          {drawn}
          <g>
            <text x={0.5} y={listTop + 0.4} fontSize={FS * 1.3} fontWeight={700} fill={INK}>Selections</text>
            {listLines.map((r, k) => {
              const ty = listTop + 1.0 + k * 0.55;
              return (
                <g key={k}>
                  <text x={0.5} y={ty} fontSize={FS * 0.9} fontWeight={700} fill={INK}>{r.label.trim()}</text>
                  {r.color && <rect x={4.0} y={ty - 0.3} width={0.36} height={0.36} rx={0.08} fill={r.color} stroke="#94a3b8" strokeWidth={0.02} />}
                  <text x={r.color ? 4.55 : 4.0} y={ty} fontSize={FS * 0.9} fill={INK}>{r.value}</text>
                </g>);
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
