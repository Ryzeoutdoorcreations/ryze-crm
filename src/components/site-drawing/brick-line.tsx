/** The "Pavers" line look (David 2026-12-03): a thin band of bricks along the line, like a paver border. */
import { brickStrokes } from "@/lib/site-drawing";

/** SVG: the band of bricks along path `d`, in screen pixels (stays thin at every zoom) */
export function BrickPath({ d, color, w, scaling = false }: { d: string; color: string; w: number; scaling?: boolean }) {
  return <>{brickStrokes(color, w).map((k, i) => (
    <path key={i} d={d} fill="none" stroke={k.color} strokeOpacity={k.alpha} strokeWidth={k.width} strokeDasharray={k.dash?.join(" ")} strokeLinejoin="miter" strokeLinecap="butt"
      vectorEffect={scaling ? undefined : "non-scaling-stroke"} style={{ pointerEvents: "none" }} />))}</>;
}

/** CSS background for a small sample of the look (buttons, the price book) */
export const brickCss = (color: string) => ({
  background: `repeating-linear-gradient(90deg, ${color} 0 1.5px, transparent 1.5px 14px), linear-gradient(${color}47, ${color}47), #fff`,
  border: `1.5px solid ${color}`,
});

/** Canvas: strokes the current path as a band of bricks `w` pixels wide-ish */
export function strokeBrick(ctx: CanvasRenderingContext2D, color: string, w: number) {
  ctx.save(); ctx.lineCap = "butt"; ctx.lineJoin = "miter";
  for (const k of brickStrokes(color, w)) {
    ctx.globalAlpha = k.alpha ?? 1; ctx.strokeStyle = k.color; ctx.lineWidth = k.width; ctx.setLineDash(k.dash ?? []); ctx.stroke();
  }
  ctx.restore();
}
