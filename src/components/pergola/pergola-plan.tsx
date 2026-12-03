"use client";
import { useRef, useState } from "react";
import { NONE, POST_EDGE, PREVIEW_SIZE, ft, lightKind, postLayout, privacyLayout, sideWall, type PergolaDesign, type Post, type Spot } from "@/lib/pergola-design";

export type PlanMode = "fans" | "lights" | "posts";

/**
 * Looking down on the pergola: roof outline, beams (1 ft in from the front and back), rafters, posts, fans (🌀) and
 * lights (💡). In the designer:
 *  - fans / lights mode: tap to place one, tap one to remove it;
 *  - posts mode: drag a post along its beam (it stops 1 ft from the ends), tap one to select it.
 * Read-only on the work order, with measurements for the installer.
 */
export function PergolaPlan({ design, mode, onTap, onPostsChange, selectedPost, onSelectPost, className }: {
  design: PergolaDesign; mode?: PlanMode; onTap?: (s: Spot, remove: number | null) => void;
  onPostsChange?: (posts: Post[]) => void; selectedPost?: number | null; onSelectPost?: (i: number | null) => void; className?: string;
}) {
  const W = design.width ?? PREVIEW_SIZE.width, D = design.depth ?? PREVIEW_SIZE.depth;
  const pad = 2.2;
  const vbW = W + pad * 2, vbH = D + pad * 2;
  const attached = design.mount === "attached";
  const side = sideWall(design);
  const posts = postLayout(design);
  const rafters: number[] = [];
  for (let x = 0; x <= W + 0.001; x += 2) rafters.push(x);
  if (design.top === "solid") rafters.splice(1, rafters.length - 1, W); // solid roof: side rafters only
  const showFans = !!design.fan && design.fan !== NONE, showLights = lightKind(design.light) === "puck";
  // svg y: front at the bottom. Beams sit 1 ft in from the front and back edges.
  const toSvg = (s: Spot) => ({ x: pad + s.x * W, y: pad + (1 - s.y) * D });
  const beamY = (row: Post["row"]) => (row === "f" ? pad + D - POST_EDGE : pad + POST_EDGE);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const moved = useRef(false);

  const toPlan = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * vbW - pad, y: ((e.clientY - r.top) / r.height) * vbH - pad };
  };

  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (!mode) return;
    const { x, y } = toPlan(e);
    if (mode === "posts") {
      // Grab the nearest post within reach (generous for fingers).
      let best = -1, dist = 2.2;
      posts.forEach((p, i) => { const dd = Math.hypot(p.x - x, beamY(p.row) - pad - y); if (dd < dist) { dist = dd; best = i; } });
      if (best >= 0) { setDrag(best); moved.current = false; e.currentTarget.setPointerCapture(e.pointerId); onSelectPost?.(best); }
      else onSelectPost?.(null);
      return;
    }
    if (!onTap) return;
    const s = { x: Math.min(1, Math.max(0, x / W)), y: Math.min(1, Math.max(0, 1 - y / D)) };
    const list = mode === "fans" ? design.fans : design.lights;
    const near = list.findIndex((p) => Math.hypot((p.x - s.x) * W, (p.y - s.y) * D) < (mode === "fans" ? 1.6 : 0.9));
    onTap({ x: Math.round(s.x * 1000) / 1000, y: Math.round(s.y * 1000) / 1000 }, near >= 0 ? near : null);
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (drag === null || !onPostsChange) return;
    const { x } = toPlan(e);
    const nx = Math.min(W - POST_EDGE, Math.max(POST_EDGE, Math.round(x * 2) / 2)); // half-foot steps, 1 ft from the ends
    if (nx === posts[drag].x) return;
    moved.current = true;
    onPostsChange(posts.map((p, i) => ({ row: p.row, x: i === drag ? nx : p.x })));
  }
  const up = () => setDrag(null);

  return (
    <svg ref={svgRef} viewBox={`0 0 ${vbW} ${vbH}`} className={className} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      style={{ touchAction: mode === "posts" ? "none" : "manipulation", cursor: mode ? (mode === "posts" ? (drag !== null ? "grabbing" : "grab") : "crosshair") : "default" }}
      role="img" aria-label={`Top-down plan, ${ft(W)} wide by ${ft(D)} deep`}>
      <rect x={0} y={0} width={vbW} height={vbH} fill="#f8fafc" />
      {attached && <rect x={0} y={0} width={vbW} height={pad} fill="#e7dfd2" />}
      {side && <rect x={side === "left" ? 0 : pad + W} y={0} width={pad} height={vbH} fill="#e7dfd2" />}
      {attached && <text x={vbW / 2} y={pad / 2 + 0.3} textAnchor="middle" fontSize={0.8} fill="#57534e">House</text>}
      {side && <text x={side === "left" ? pad / 2 : pad + W + pad / 2} y={pad + D / 2} textAnchor="middle" fontSize={0.8} fill="#57534e"
        transform={`rotate(${side === "left" ? -90 : 90} ${side === "left" ? pad / 2 : pad + W + pad / 2} ${pad + D / 2})`}>House</text>}
      {/* roof outline */}
      <rect x={pad} y={pad} width={W} height={D} fill={design.top === "solid" ? "#e5e7eb" : "#ffffff"} stroke="#94a3b8" strokeWidth={0.06} />
      {rafters.map((x) => <line key={x} x1={pad + x} x2={pad + x} y1={pad} y2={pad + D} stroke="#cbd5e1" strokeWidth={0.08} />)}
      {/* beams */}
      <line x1={pad} x2={pad + W} y1={beamY("f")} y2={beamY("f")} stroke="#64748b" strokeWidth={0.3} />
      {attached ? <line x1={pad} x2={pad + W} y1={pad + 0.1} y2={pad + 0.1} stroke="#64748b" strokeWidth={0.15} />
        : <line x1={pad} x2={pad + W} y1={beamY("b")} y2={beamY("b")} stroke="#64748b" strokeWidth={0.3} />}
      {/* privacy walls (2×6 boards), post to post */}
      {privacyLayout(design).map((w) => {
        const fx = posts.filter((p) => p.row === "f").map((p) => p.x), bx = posts.filter((p) => p.row === "b").map((p) => p.x);
        const yB = attached ? pad + 0.2 : beamY("b");
        let x1: number, x2: number, y1: number, y2: number;
        if (w.side === "front" || w.side === "back") { const xs = w.side === "front" ? fx : bx; if (xs.length < 2) return null; x1 = pad + xs[0]; x2 = pad + xs[xs.length - 1]; y1 = y2 = beamY(w.side === "front" ? "f" : "b"); }
        else { const x = pad + (fx.length ? (w.side === "left" ? fx[0] : fx[fx.length - 1]) : w.side === "left" ? POST_EDGE : W - POST_EDGE); x1 = x2 = x; y1 = beamY("f"); y2 = yB; }
        return <g key={w.side}><line x1={x1} x2={x2} y1={y1} y2={y2} stroke="#92400e" strokeWidth={0.45} strokeOpacity={0.35} />
          <line x1={x1} x2={x2} y1={y1} y2={y2} stroke="#92400e" strokeWidth={0.45} strokeDasharray="0.12 0.22" /></g>;
      })}
      {/* the 1 ft no-post zones at each end of the beams, shown while moving posts */}
      {mode === "posts" && <g fill="#fecaca" opacity={0.6}>
        <rect x={pad} y={pad} width={POST_EDGE} height={D} /><rect x={pad + W - POST_EDGE} y={pad} width={POST_EDGE} height={D} /></g>}
      {/* lights then fans */}
      {showLights && design.lights.map((s, i) => { const p = toSvg(s); return <g key={`l${i}`} opacity={mode && mode !== "lights" ? 0.5 : 1}><circle cx={p.x} cy={p.y} r={0.5} fill="#fde68a" stroke="#d97706" strokeWidth={0.1} /><circle cx={p.x} cy={p.y} r={0.18} fill="#f59e0b" /></g>; })}
      {showFans && design.fans.map((s, i) => { const p = toSvg(s); return (
        <g key={`f${i}`} opacity={mode && mode !== "fans" ? 0.5 : 1}>
          <circle cx={p.x} cy={p.y} r={2.15} fill="#ede9fe" fillOpacity={0.55} stroke="#7c3aed" strokeWidth={0.1} strokeDasharray="0.3 0.2" />
          {[0, 72, 144, 216, 288].map((a) => <rect key={a} x={p.x} y={p.y - 0.18} width={1.9} height={0.36} rx={0.15} fill="#6d28d9" transform={`rotate(${a} ${p.x} ${p.y})`} />)}
          <circle cx={p.x} cy={p.y} r={0.42} fill="#4c1d95" />
        </g>); })}
      {/* posts */}
      {posts.map((p, i) => {
        const on = mode === "posts" && selectedPost === i;
        return (
          <g key={p.id}>
            {mode === "posts" && <circle cx={pad + p.x} cy={beamY(p.row)} r={0.95} fill={on ? "#7c3aed" : "#334155"} opacity={on ? 0.25 : 0.1} />}
            <rect x={pad + p.x - 0.3} y={beamY(p.row) - 0.3} width={0.6} height={0.6} fill={on ? "#7c3aed" : "#334155"} />
            {(mode === "posts" || !mode) && <text x={pad + p.x} y={beamY(p.row) + (p.row === "f" ? 1.25 : -0.75)} textAnchor="middle" fontSize={0.6} fill={on ? "#6d28d9" : "#64748b"} fontWeight={on ? 700 : 500}>{ft(p.x)}</text>}
          </g>);
      })}
      {/* measurements */}
      <text x={pad + W / 2} y={vbH - 0.35} textAnchor="middle" fontSize={0.85} fill="#475569" fontWeight={600}>{ft(W)} wide · front</text>
      {side !== "left" ? <text x={0.7} y={pad + D / 2} textAnchor="middle" fontSize={0.85} fill="#475569" fontWeight={600} transform={`rotate(-90 0.7 ${pad + D / 2})`}>{ft(D)} deep</text>
        : <text x={vbW - 0.7} y={pad + D / 2} textAnchor="middle" fontSize={0.85} fill="#475569" fontWeight={600} transform={`rotate(90 ${vbW - 0.7} ${pad + D / 2})`}>{ft(D)} deep</text>}
    </svg>
  );
}
