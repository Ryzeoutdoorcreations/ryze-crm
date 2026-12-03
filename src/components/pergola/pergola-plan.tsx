"use client";
import { NONE, PREVIEW_SIZE, ft, lightKind, type PergolaDesign, type Spot } from "@/lib/pergola-design";

/**
 * Looking down on the pergola: posts, rafters, fans (🌀) and lights (💡). In the designer, tapping places the active
 * item and tapping one that's already there removes it. Read-only on the work order, with measurements for the installer.
 */
export function PergolaPlan({ design, mode, onTap, className }: { design: PergolaDesign; mode?: "fans" | "lights"; onTap?: (s: Spot, remove: number | null) => void; className?: string }) {
  const W = design.width ?? PREVIEW_SIZE.width, D = design.depth ?? PREVIEW_SIZE.depth;
  const pad = 2.2;
  const vbW = W + pad * 2, vbH = D + pad * 2;
  const attached = design.mount === "attached";
  const n = Math.max(2, Math.ceil(W / 12) + 1);
  const xs = Array.from({ length: n }, (_, i) => (i * W) / (n - 1));
  const rafters: number[] = [];
  for (let x = -1; x <= W + 1.001; x += 2) rafters.push(x);
  const showFans = !!design.fan && design.fan !== NONE, showLights = lightKind(design.light) === "puck";
  // svg y: front at the bottom.
  const toSvg = (s: Spot) => ({ x: pad + s.x * W, y: pad + (1 - s.y) * D });

  function tap(e: React.PointerEvent<SVGSVGElement>) {
    if (!onTap || !mode) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * vbW - pad, y = ((e.clientY - r.top) / r.height) * vbH - pad;
    const s = { x: Math.min(1, Math.max(0, x / W)), y: Math.min(1, Math.max(0, 1 - y / D)) };
    const list = mode === "fans" ? design.fans : design.lights;
    const near = list.findIndex((p) => Math.hypot((p.x - s.x) * W, (p.y - s.y) * D) < (mode === "fans" ? 1.6 : 0.9));
    onTap({ x: Math.round(s.x * 1000) / 1000, y: Math.round(s.y * 1000) / 1000 }, near >= 0 ? near : null);
  }

  return (
    <svg viewBox={`0 0 ${vbW} ${vbH}`} className={className} onPointerDown={tap} style={{ touchAction: "manipulation", cursor: onTap ? "crosshair" : "default" }}
      role="img" aria-label={`Top-down plan, ${ft(W)} wide by ${ft(D)} deep`}>
      <rect x={0} y={0} width={vbW} height={vbH} fill="#f8fafc" />
      {attached && <rect x={0} y={0} width={vbW} height={pad - 1} fill="#e7dfd2" />}
      {attached && <text x={vbW / 2} y={(pad - 1) / 2 + 0.35} textAnchor="middle" fontSize={0.8} fill="#57534e">House</text>}
      {/* roof outline incl. overhang */}
      <rect x={pad - 1} y={attached ? pad - 1 : pad - 1} width={W + 2} height={D + 2} fill={design.top === "solid" ? "#e5e7eb" : "#ffffff"} stroke="#cbd5e1" strokeWidth={0.06} />
      {rafters.map((x) => <line key={x} x1={pad + x} x2={pad + x} y1={pad - 1} y2={pad + D + 1} stroke="#cbd5e1" strokeWidth={0.08} />)}
      {/* beams */}
      <line x1={pad - 1} x2={pad + W + 1} y1={pad + D} y2={pad + D} stroke="#64748b" strokeWidth={0.3} />
      <line x1={pad - 1} x2={pad + W + 1} y1={pad} y2={pad} stroke="#64748b" strokeWidth={attached ? 0.15 : 0.3} />
      {/* posts */}
      {xs.map((x) => <rect key={`f${x}`} x={pad + x - 0.3} y={pad + D - 0.3} width={0.6} height={0.6} fill="#334155" />)}
      {!attached && xs.map((x) => <rect key={`b${x}`} x={pad + x - 0.3} y={pad - 0.3} width={0.6} height={0.6} fill="#334155" />)}
      {/* lights then fans on top */}
      {showLights && design.lights.map((s, i) => { const p = toSvg(s); return <g key={`l${i}`} opacity={mode === "fans" ? 0.55 : 1}><circle cx={p.x} cy={p.y} r={0.5} fill="#fde68a" stroke="#d97706" strokeWidth={0.1} /><circle cx={p.x} cy={p.y} r={0.18} fill="#f59e0b" /></g>; })}
      {showFans && design.fans.map((s, i) => { const p = toSvg(s); return (
        <g key={`f${i}`} opacity={mode === "lights" ? 0.55 : 1}>
          <circle cx={p.x} cy={p.y} r={2.15} fill="#ede9fe" fillOpacity={0.55} stroke="#7c3aed" strokeWidth={0.1} strokeDasharray="0.3 0.2" />
          {[0, 72, 144, 216, 288].map((a) => <rect key={a} x={p.x} y={p.y - 0.18} width={1.9} height={0.36} rx={0.15} fill="#6d28d9" transform={`rotate(${a} ${p.x} ${p.y})`} />)}
          <circle cx={p.x} cy={p.y} r={0.42} fill="#4c1d95" />
        </g>); })}
      {/* measurements */}
      <text x={pad + W / 2} y={vbH - 0.35} textAnchor="middle" fontSize={0.85} fill="#475569" fontWeight={600}>{ft(W)} wide · front</text>
      <text x={0.7} y={pad + D / 2} textAnchor="middle" fontSize={0.85} fill="#475569" fontWeight={600} transform={`rotate(-90 0.7 ${pad + D / 2})`}>{ft(D)} deep</text>
    </svg>
  );
}
