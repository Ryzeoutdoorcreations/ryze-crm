/** A small picture of a Shapes library shape (an outline or an object), for the library and Settings › Drawing shapes. */
import type { DrawSymbol } from "@/lib/site-drawing";

type XY = [number, number];
const d = (pts: XY[], closed: boolean) => (pts.length ? `M${pts.map((q) => q.join(",")).join("L")}${closed ? "Z" : ""}` : "");

export function ShapeThumb({ outline, water, sym, className = "h-16 w-16" }: { outline?: XY[]; water?: boolean; sym?: Pick<DrawSymbol, "w" | "h" | "parts">; className?: string }) {
  const pts = outline ?? sym?.parts.filter((p) => p.kind !== "text").flatMap((p) => p.pts) ?? [];
  if (!pts.length) return <span className={`${className} rounded-lg border border-dashed border-slate-300`} />;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max(x1 - x0, y1 - y0) * 0.1 + 0.2;
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`} className={`${className} rounded-lg border border-slate-200 bg-white`} aria-hidden>
      {outline ? <path d={d(outline, true)} fill={water ? "#bae6fd" : "#f1f5f9"} stroke={water ? "#0284c7" : "#111827"} strokeWidth={1.4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        : sym!.parts.map((p, i) => p.kind === "text" ? null : p.kind === "count"
          ? <g key={i}>{p.pts.map(([x, y], j) => <circle key={j} cx={x} cy={y} r={0.5} fill="#64748b" />)}</g>
          : <path key={i} d={d(p.pts as XY[], p.kind === "area")} fill={p.kind !== "area" ? "none" : p.category === "cutout" ? "#bae6fd" : "#fff"}
              stroke={p.color ?? (p.category === "cutout" ? "#0284c7" : "#111827")} strokeWidth={1.2} strokeDasharray={p.dash === "dashed" ? "3 2" : undefined} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
    </svg>);
}
