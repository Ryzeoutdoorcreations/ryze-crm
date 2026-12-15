/**
 * Draws the site drawing as one picture (JPEG data URL) for the quote, the customer's proposal and the crew's work order:
 * the satellite view under the shapes, every edge's length, a scale bar, and a legend for the crew (names live only in the legend).
 * Runs in the browser. Tiles come from /api/map-tile (same site), so the canvas can be saved.
 */
import { strokeBrick } from "./brick-line";
import { sidesOf } from "./geometry";
import { fillFor, type SwatchProduct } from "./textures";
import { flagGlyph, plantGlyph, plantModelOf } from "@/lib/plant-models";
import { areaSqFt, categoryOf, coversOf, cutOut, dashArray, isTurfItem, turfRolls, perOf, rollSpec, edgeFt, fmtMeasure, measureAll, isReference, isOutline, isPuttingFlag, symbolFt, type DrawingData, type DrawSymbol, type ProductDraw, type Pt, type Shape } from "@/lib/site-drawing";

const TILE = 256;
const worldPx = (p: Pt, z: number): [number, number] => {
  const s = TILE * 2 ** z, sin = Math.sin((p[0] * Math.PI) / 180);
  return [((p[1] + 180) / 360) * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s];
};
const loadImg = (src: string) => new Promise<HTMLImageElement | null>((ok) => {
  const img = new Image(); img.onload = () => ok(img); img.onerror = () => ok(null); img.src = src;
  setTimeout(() => ok(null), 8000);
});

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, bg = "rgba(15,23,42,.82)", fg = "#fff") {
  ctx.font = `600 ${size}px system-ui, -apple-system, sans-serif`;
  const w = ctx.measureText(text).width + size * 0.9, h = size * 1.6;
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, x, y + 1);
}

export async function drawingPicture(data: DrawingData, title: string, subtitle: string, maxNative = 21, products: Map<string, SwatchProduct & { symbol?: string | null; name?: string; unit?: string; draw?: ProductDraw | null }> = new Map(), symbols: Map<string, DrawSymbol> = new Map()): Promise<string | null> {
  const shapes = data.shapes.filter((s) => s.points.length);
  const pts = shapes.flatMap((s) => s.points);
  if (!pts.length) return null;
  const MAXW = 1800, MAXH = 1200, PAD = 90;
  // Biggest zoom (sharpest) at which every shape fits.
  // A grid drawing has no satellite tiles to stay sharp for, so it can zoom in further and fill the picture.
  let z = data.satellite === false ? 24 : 21;
  for (; z > 12; z -= data.satellite === false ? 0.25 : 1) {
    const px = pts.map((p) => worldPx(p, z));
    const w = Math.max(...px.map((p) => p[0])) - Math.min(...px.map((p) => p[0])), h = Math.max(...px.map((p) => p[1])) - Math.min(...px.map((p) => p[1]));
    if (w <= MAXW - 2 * PAD && h <= MAXH - 2 * PAD) break;
  }
  const px = pts.map((p) => worldPx(p, z));
  let x0 = Math.min(...px.map((p) => p[0])) - PAD, y0 = Math.min(...px.map((p) => p[1])) - PAD;
  let W = Math.max(...px.map((p) => p[0])) + PAD - x0, H = Math.max(...px.map((p) => p[1])) + PAD - y0;
  // At least a 4:3-ish picture so small jobs still look like a site plan.
  if (W < 1200) { x0 -= (1200 - W) / 2; W = 1200; }
  if (H < 800) { y0 -= (800 - H) / 2; H = 800; }
  W = Math.round(W); H = Math.round(H);
  const measured = measureAll(shapes);
  // The legend for the crew: one row per product (and look), with a sample of how it's drawn and how much there is
  type Row = { s: Shape; name: string; qty: number; rolls: number[]; rollW: number };
  const legend = new Map<string, Row>();
  for (const s of shapes) {
    if (s.kind === "text" || s.category === "dimension" || s.category === "door" || isOutline(s.category)) continue;
    const pid = s.items[0]?.productId, name = (pid && products.get(pid)?.name) || s.label || categoryOf(s.category).label;
    const k = `${pid ?? s.category}|${s.kind}|${s.color ?? ""}|${s.dash ?? ""}|${pid ? "" : name}`, m = measured.get(s.id)!;
    const row = legend.get(k) ?? { s, name, qty: 0, rolls: [] as number[], rollW: 15 };
    const pp = pid ? products.get(pid) : undefined, pd = pp?.name && pp.unit ? { name: pp.name, unit: pp.unit, draw: pp.draw ?? null } : null;
    if (pd && isTurfItem(pd)) { const tr = turfRolls(s, rollSpec(pd), shapes); row.rolls.push(...(tr?.rolls ?? [])); row.rollW = tr?.width ?? 15; }
    row.qty += s.category === "structure" ? 0 : m.measure; legend.set(k, row);
  }
  const keyRows = [...legend.values()].sort((a, b) => ["area", "line", "count"].indexOf(a.s.kind) - ["area", "line", "count"].indexOf(b.s.kind) || a.name.localeCompare(b.name));
  const KEY = 100 + Math.ceil(keyRows.length / 2) * 46 + 24;

  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H + KEY;
  const ctx = canvas.getContext("2d")!;
  const light = data.satellite === false, ink = light ? "#111827" : "#ffffff";
  ctx.fillStyle = light ? "#fbfaf7" : "#f1f5f9"; ctx.fillRect(0, 0, W, H);
  // Grid (shows when there's no satellite picture)
  ctx.strokeStyle = light ? "#efe4dc" : "#e2e8f0"; ctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
  for (let gy = 0; gy < H; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

  const ftPx0 = (156543.03392 * Math.cos((pts[0][0] * Math.PI) / 180)) / 2 ** z * 3.280839895;
  if (data.satellite !== false) {
    // Tiles come at most at the imagery's sharpest zoom (past it we stretch them, same as the map does).
    const tz = Math.min(z, maxNative), scale = 2 ** (z - tz), ts = TILE * scale;
    // The satellite picture as the rep lined it up (turned and calibrated): the same turn/scale/shift, in picture pixels
    const fit = data.sat ?? { rot: 0, scale: 1, dx: 0, dy: 0 }, o = worldPx(data.origin ?? data.center, z), O: [number, number] = [o[0] - x0, o[1] - y0];
    const a = (fit.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), tx = fit.dx / ftPx0, ty = fit.dy / ftPx0;
    // the picture's corners, back in the untouched satellite's pixels, say which tiles are needed
    const back = ([x, y]: [number, number]): [number, number] => { const u = (x - O[0] - tx) / fit.scale, v = (y - O[1] - ty) / fit.scale; return [O[0] + u * ca + v * sa + x0, O[1] - u * sa + v * ca + y0]; };
    const cs = ([[0, 0], [W, 0], [W, H], [0, H]] as [number, number][]).map(back);
    const bx0 = Math.min(...cs.map((c) => c[0])), bx1 = Math.max(...cs.map((c) => c[0])), by0 = Math.min(...cs.map((c) => c[1])), by1 = Math.max(...cs.map((c) => c[1]));
    const tx0 = Math.floor(bx0 / ts), ty0 = Math.floor(by0 / ts), tx1 = Math.floor(bx1 / ts), ty1 = Math.floor(by1 / ts);
    ctx.save();
    ctx.translate(O[0] + tx, O[1] + ty); ctx.rotate(a); ctx.scale(fit.scale, fit.scale); ctx.translate(-O[0], -O[1]);
    const jobs: Promise<void>[] = [];
    if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= 400) for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++)
      jobs.push(loadImg(`/api/map-tile/${tz}/${x}/${y}`).then((img) => { if (img) ctx.drawImage(img, x * ts - x0, y * ts - y0, ts, ts); }));
    await Promise.all(jobs);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.fillRect(0, 0, W, H);
  }
  const at = (p: Pt): [number, number] => { const [x, y] = worldPx(p, z); return [x - x0, y - y0]; };
  // Pattern fills (product swatches or built-in turf/paver/rock), scaled to real feet at this zoom
  const ftPx = (156543.03392 * Math.cos((pts[0][0] * Math.PI) / 180)) / 2 ** z * 3.280839895;
  const patterns = new Map<string, CanvasPattern>();
  await Promise.all(shapes.map(async (s) => {
    const f = isReference(s.category) && !s.fill && s.category !== "house" && s.category !== "patio" ? null : fillFor(s, products);
    if (!f || patterns.has(f.key)) return;
    const img = await loadImg(f.url);
    if (!img) return;
    const size = Math.max(4, Math.round(f.ft / ftPx)), sizeH = Math.max(4, Math.round((f.h ?? f.ft) / ftPx)), tile = document.createElement("canvas");
    tile.width = size; tile.height = sizeH;
    const tc = tile.getContext("2d");
    if (!tc) return;
    if (f.h) tc.drawImage(img, 0, 0, size, sizeH); // a photo that isn't square: stretched to exactly its feet
    else { const k = Math.max(size / img.width, size / img.height); tc.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k); }
    const pat = ctx.createPattern(tile, "repeat");
    if (pat) patterns.set(f.key, pat);
  }));

  // Shapes: by layer (Bring to Front / Send to Back), then references first (underneath), then areas, then lines, then counts.
  // (a covered patio is a roof, so it goes on top of the pavers under it, David 2026-12-15)
  const under = (s: Shape) => isReference(s.category) && s.category !== "patio";
  const order = [...shapes].sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || (under(b) ? 1 : 0) - (under(a) ? 1 : 0) || ["area", "line", "count", "text"].indexOf(a.kind) - ["area", "line", "count", "text"].indexOf(b.kind)
    // same as the drawing screen: on the same layer, smaller areas sit on top of bigger ones (pavers inside turf)
    || (a.kind === "area" && b.kind === "area" ? areaSqFt(b.points) - areaSqFt(a.points) : 0));
  const flagOf = (s: Shape) => s.kind === "count" && isPuttingFlag(`${(s.items[0] && products.get(s.items[0].productId)?.name) || ""} ${s.label}`);
  /** A tree / plant's top-view symbol for its picked look (David 2026-12-06), `r` px round (x, y). */
  const drawPlant = (ctx: CanvasRenderingContext2D, s: Shape, x: number, y: number, r: number, lw: number) => {
    const pr = s.items[0] ? products.get(s.items[0].productId) : undefined, k = plantModelOf(s, pr, s.label, symbolFt(s));
    const parts = flagOf(s) ? flagGlyph() : plantGlyph(k, pr?.name ?? s.label);
    ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.setLineDash([]); ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (const gp of parts) {
      const path = new Path2D(gp.d);
      if (gp.fill && gp.fill !== "none") { ctx.fillStyle = gp.fill; ctx.fill(path); }
      if (gp.stroke) { ctx.strokeStyle = gp.stroke; ctx.lineWidth = ((gp.w ?? 1) * lw) / r; ctx.stroke(path); }
    }
    ctx.restore();
  };
  const symFor = (s: Shape) => { const id = s.kind !== "count" ? null : s.sym ?? (s.items[0] ? products.get(s.items[0].productId)?.symbol : null); return id ? symbols.get(id) : undefined; };
  for (const s of order) {
    const c = categoryOf(s.category), xy = s.points.map(at), ref = isReference(s.category) && s.category !== "cutout";
    ctx.setLineDash(ref && !isOutline(s.category) ? [14, 10] : []);
    if (s.dash && s.dash !== "brick") ctx.setLineDash(dashArray(s.dash, 5)!);
    ctx.lineCap = s.dash === "dotted" ? "round" : "butt";
    if (s.kind === "area" && xy.length >= 3) {
      ctx.beginPath(); xy.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      const f = s.fill || (!ref && s.category !== "cutout") ? fillFor(s, products) : null, pat = f ? patterns.get(f.key) : undefined;
      // the fill goes around shapes drawn inside it (they're their own sections, David 2026-12-09); the outline stays whole
      const hs = s.override == null ? coversOf(s, shapes).map((h) => h.points.map(at) as [number, number][]) : [];
      const net = hs.length ? cutOut(xy as [number, number][], hs) : null;
      const fillPath = net ? new Path2D(net.flatMap((poly) => poly.map((r) => `M${r.map(([x, y]) => `${x},${y}`).join("L")}Z`)).join("")) : null;
      const paint = () => (fillPath ? ctx.fill(fillPath, "evenodd") : ctx.fill());
      if (pat) { ctx.globalAlpha = 0.95; ctx.fillStyle = pat; paint(); ctx.globalAlpha = 1; }
      else if (!ref) { ctx.fillStyle = c.color + (s.category === "cutout" ? "88" : "59"); paint(); }
      ctx.strokeStyle = s.color ?? (pat ? (light ? "#1f2937" : "#ffffff") : ref ? ink : c.color); ctx.lineWidth = s.color || s.dash ? 5 : pat ? 2 : ref ? 3 : 4;
      if (s.dash === "brick") strokeBrick(ctx, s.color ?? "#7c2d12", 5); else ctx.stroke();
    } else if (s.category === "door" && xy.length >= 2) {
      // a door on the house: a gap in the wall with a blue line across it
      ctx.setLineDash([]); ctx.lineCap = "butt";
      ctx.beginPath(); ctx.moveTo(xy[0][0], xy[0][1]); ctx.lineTo(xy[1][0], xy[1][1]);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(10, 0.9 / ftPx); ctx.stroke();
      ctx.strokeStyle = "#0369a1"; ctx.lineWidth = 4; ctx.stroke();
    } else if (s.category === "structure" && xy.length >= 2) {
      // house walls: a thick grey band with a dark edge, like ArcSite's Wall
      const wpx = Math.max(8, 0.7 / ftPx);
      ctx.setLineDash([]); ctx.lineJoin = "miter";
      ctx.beginPath(); xy.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = "#111827"; ctx.lineWidth = wpx + 4; ctx.stroke();
      ctx.strokeStyle = "#6b7280"; ctx.lineWidth = wpx; ctx.stroke();
      ctx.lineJoin = "round";
    } else if (s.category === "dimension") {
      continue; // drawn with the labels
    } else if (s.kind === "line" && xy.length >= 2) {
      ctx.beginPath(); xy.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (!light) { ctx.strokeStyle = "rgba(15,23,42,.55)"; ctx.lineWidth = 9; ctx.stroke(); }
      if (s.dash === "brick") strokeBrick(ctx, s.color ?? (ref ? "#7c2d12" : c.color), 6);
      else { ctx.strokeStyle = s.color ?? (ref ? ink : c.color); ctx.lineWidth = ref ? 3 : 6; ctx.stroke(); }
    } else if (s.kind === "count" && symFor(s)) {
      // a custom shape (Settings › Drawing shapes) at its real size, turned the way the rep turned it
      const sy = symFor(s)!;
      for (const p0 of s.points) {
        const [x, y] = at(p0);
        ctx.save(); ctx.translate(x, y); ctx.rotate(((s.rot ?? 0) * Math.PI) / 180); ctx.scale(1 / ftPx, 1 / ftPx); ctx.lineJoin = "round";
        for (const part of sy.parts) {
          const pc = categoryOf(part.category);
          if (part.kind === "text") { if (part.pts[0] && part.label) { ctx.fillStyle = part.color ?? "#111827"; ctx.font = "600 1px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(part.label, part.pts[0][0], part.pts[0][1]); } continue; }
          if (part.kind === "count") { ctx.fillStyle = pc.color; for (const [px, py] of part.pts) { ctx.beginPath(); ctx.arc(px, py, 0.6, 0, Math.PI * 2); ctx.fill(); } continue; }
          if (part.pts.length < 2) continue;
          ctx.beginPath(); part.pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
          if (part.kind === "area") {
            ctx.closePath();
            ctx.fillStyle = part.category === "cutout" ? "#bae6fd" : isOutline(part.category) || isReference(part.category) ? "#ffffff" : pc.color + "66"; ctx.fill();
          }
          ctx.setLineDash(part.dash && part.dash !== "brick" ? dashArray(part.dash, 2.5 * ftPx)! : []);
          ctx.strokeStyle = part.color ?? (part.category === "structure" ? "#4b5563" : part.kind === "area" || isReference(part.category) || isOutline(part.category) ? "#111827" : pc.color);
          ctx.lineWidth = (part.category === "structure" ? 6 : 2.5) * ftPx; ctx.stroke();
        }
        ctx.restore();
      }
    } else if (s.kind === "count") {
      const r = Math.max(10, symbolFt(s) / ftPx / 2);
      for (const [x, y] of xy) {
        if (s.category === "tree" || flagOf(s)) { drawPlant(ctx, s, x, y, r, 1.6); continue; }
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = c.color + "40"; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = c.color; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fillStyle = c.color; ctx.fill();
      }
    }
    ctx.setLineDash([]); ctx.lineCap = "butt";
  }
  // Names and sizes go where they belong; edge lengths only where they don't cover another label.
  const taken: [number, number, number, number][] = [];
  const free = (x: number, y: number, w: number, h: number) => !taken.some(([a, b, c, d]) => x - w / 2 < c && x + w / 2 > a && y - h / 2 < d && y + h / 2 > b);
  const take = (x: number, y: number, w: number, h: number) => taken.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
  // No names on the plan itself (David): the legend at the bottom says what's what.
  // Every side's length is an ArcSite-style dimension line just outside the shape: thin extension lines, arrows at both
  // ends, and the number set into a gap in the line (no bubbles). On the satellite they're white with a dark edge.
  const dimInk = light ? "#111827" : "#ffffff", dimHalo = light ? "rgba(251,250,247,.95)" : "rgba(15,23,42,.85)";
  const ftText = (ft: number) => { const inches = Math.round(ft * 12); return inches % 12 && ft < 30 ? `${Math.floor(inches / 12)}' ${inches % 12}"` : `${Math.round(ft)}'`; };
  const dimLine = (a: Pt, b: Pt, off: number, force = false) => {
    const [ax, ay] = at(a), [bx, by] = at(b), L = Math.hypot(bx - ax, by - ay);
    if (L < 30) return;
    const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy * off, ny = ux * off;
    const p1 = [ax + nx, ay + ny], p2 = [bx + nx, by + ny], mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
    const text = ftText(edgeFt(a, b));
    ctx.font = "500 19px system-ui, -apple-system, sans-serif";
    const tw = ctx.measureText(text).width + 12, fits = L > tw + 34;
    // the number's spot (as a box around it, whichever way the line runs) mustn't land on another number
    const bw = Math.abs(ux) * tw + Math.abs(uy) * 24, bh = Math.abs(uy) * tw + Math.abs(ux) * 24;
    if (!force && !free(mx, my, bw, bh)) return;
    take(mx, my, bw, bh);
    const g = fits ? tw / 2 : 0;
    const stroke = (w: number, col: string) => {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash([]); ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]); ctx.lineTo(mx - ux * g, my - uy * g); ctx.moveTo(mx + ux * g, my + uy * g); ctx.lineTo(p2[0], p2[1]);
      if (off) { const ex = Math.sign(off) * -uy * 6, ey = Math.sign(off) * ux * 6; ctx.moveTo(ax + nx * 0.15, ay + ny * 0.15); ctx.lineTo(p1[0] + ex, p1[1] + ey); ctx.moveTo(bx + nx * 0.15, by + ny * 0.15); ctx.lineTo(p2[0] + ex, p2[1] + ey); }
      for (const [px, py, d] of [[p1[0], p1[1], 1], [p2[0], p2[1], -1]]) {
        ctx.moveTo(px + d * (ux * 13 - uy * 5), py + d * (uy * 13 + ux * 5)); ctx.lineTo(px, py); ctx.lineTo(px + d * (ux * 13 + uy * 5), py + d * (uy * 13 - ux * 5));
      }
      ctx.stroke();
    };
    if (!light) stroke(4.5, "rgba(15,23,42,.7)");
    stroke(1.8, dimInk);
    let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
    if (!fits) ctx.translate(0, -16);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.strokeStyle = dimHalo; ctx.lineWidth = 5; ctx.strokeText(text, 0, 1);
    ctx.fillStyle = dimInk; ctx.fillText(text, 0, 1);
    ctx.restore();
  };
  const outward = (s: Shape, k: number, gap: number) => {
    const n = s.points.length, xy = s.points.map(at), a = xy[k], b = xy[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (s.kind !== "area" || n < 3) return -gap; // open lines: the dimension sits on one side
    const cx = xy.reduce((t, q) => t + q[0], 0) / n, cy = xy.reduce((t, q) => t + q[1], 0) / n, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    return (cx - (a[0] + b[0]) / 2) * nx + (cy - (a[1] + b[1]) / 2) * ny > 0 ? -gap : gap;
  };
  // measurements the rep drew first, then "Add Dimensions" shapes, then every other side where there's room
  for (const s of order) if (s.category === "dimension" && s.points.length >= 2) dimLine(s.points[0], s.points[s.points.length - 1], 0, true);
  for (const pass of [true, false]) for (const s of order) {
    const curved = !!s.arcPts?.length, sides = curved ? sidesOf(s.points.map(at), s.kind === "area", s.arcPts) : null;
    if (!!s.dims !== pass || (s.kind !== "area" && s.kind !== "line") || s.category === "dimension" || s.points.length < 2 || (sides?.length ?? s.points.length) > (pass ? 40 : 12)) continue;
    // Plain outlines and measuring areas only get lengths when the rep asked (Add Dimensions)
    if (!pass && isReference(s.category) && s.category !== "structure") continue;
    // a wavy freehand line (drain pipe, wire) is measured as one length in the legend, not side by side
    if (!pass && !curved && s.kind === "line" && s.points.length > 3 && s.points.some((p0, k) => k > 0 && edgeFt(s.points[k - 1], p0) < 8)) continue;
    if (sides) {
      // a shape with curved sides (Arc tool): straight sides get dimension lines, curves get their length by the curve
      for (const sd of sides) {
        if (!sd.inner.length) { if (edgeFt(s.points[sd.a], s.points[sd.b]) >= 2) dimLine(s.points[sd.a], s.points[sd.b], outward(s, sd.a, s.category === "structure" ? 34 : 26), pass); continue; }
        const run = [sd.a, ...sd.inner, sd.b].map((i) => s.points[i]);
        let ft = 0;
        for (let i = 1; i < run.length; i++) ft += edgeFt(run[i - 1], run[i]);
        if (ft < 2) continue;
        const [ax, ay] = at(s.points[sd.a]), [bx, by] = at(s.points[sd.b]), L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L, off = (Math.sign(sd.h) || 1) * 22;
        const mx = sd.apex[0] - uy * off, my = sd.apex[1] + ux * off, text = `⌒ ${ftText(ft)}`;
        ctx.font = "500 19px system-ui, -apple-system, sans-serif";
        const tw = ctx.measureText(text).width + 12;
        if (!pass && !free(mx, my, tw, 24)) continue;
        take(mx, my, tw, 24);
        let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
        ctx.strokeStyle = dimHalo; ctx.lineWidth = 5; ctx.strokeText(text, 0, 1);
        ctx.fillStyle = dimInk; ctx.fillText(text, 0, 1);
        ctx.restore();
      }
      continue;
    }
    const n = s.points.length, edges = s.kind === "area" && n >= 3 ? n : n - 1, done: [number, number][] = [];
    for (let k = 0; k < edges; k++) {
      const a = s.points[k], b = s.points[(k + 1) % n], ft = edgeFt(a, b);
      if (ft < 2) continue;
      // a rectangle's opposite side says the same thing: like ArcSite, one length per pair of matching sides
      const [ax, ay] = at(a), [bx, by] = at(b), dir = Math.atan2(by - ay, bx - ax);
      if (!pass && done.some(([d, f2]) => Math.abs(Math.sin(d - dir)) < 0.05 && Math.abs(f2 - ft) < 0.5)) continue;
      done.push([dir, ft]);
      dimLine(a, b, outward(s, k, s.category === "structure" ? 34 : 26), pass);
    }
  }
  // Notes and callouts (text with an arrow to what it's about)
  for (const s of order) {
    if (s.kind !== "text" || !s.points.length || !s.label.trim()) continue;
    const [x, y] = at(s.points[0]);
    if (s.points[1]) {
      const [tx, ty] = at(s.points[1]), bend = s.points[2] ? at(s.points[2]) : null, [fx, fy] = bend ?? [x, y], ang = Math.atan2(ty - fy, tx - fx);
      ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); if (bend) ctx.lineTo(bend[0], bend[1]); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 18 * Math.cos(ang - 0.4), ty - 18 * Math.sin(ang - 0.4)); ctx.lineTo(tx - 18 * Math.cos(ang + 0.4), ty - 18 * Math.sin(ang + 0.4));
      ctx.closePath(); ctx.fillStyle = "#0f172a"; ctx.fill();
    }
    // plain text like ArcSite's, with a soft edge so it reads over the satellite
    // the size picked with Annotate (S … XXL), one row per line
    const tk = s.size && s.size > 0 ? s.size : 1, rows = s.label.trim().slice(0, 300).split("\n").slice(0, 8), lh = 30 * tk;
    ctx.font = `500 ${Math.round(26 * tk)}px system-ui, -apple-system, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    rows.forEach((row, i) => {
      const ry = y + (i - (rows.length - 1) / 2) * lh;
      ctx.strokeStyle = light ? "rgba(251,250,247,.95)" : "rgba(255,255,255,.9)"; ctx.lineWidth = 7 * tk; ctx.strokeText(row.slice(0, 80), x, ry);
      ctx.fillStyle = "#0f172a"; ctx.fillText(row.slice(0, 80), x, ry);
    });
  }
  // Scale bar and north arrow
  const ftPerPx = (156543.03392 * Math.cos((pts[0][0] * Math.PI) / 180)) / 2 ** z * 3.280839895;
  const nice = [5, 10, 20, 25, 50, 100, 200].find((f) => f / ftPerPx >= 120) ?? 200, bar = nice / ftPerPx;
  ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.beginPath(); ctx.roundRect(20, H - 64, bar + 40, 46, 10); ctx.fill();
  ctx.fillStyle = "#0f172a"; ctx.fillRect(40, H - 34, bar, 6);
  ctx.font = "600 16px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(`${nice} ft`, 40 + bar / 2, H - 46);
  pill(ctx, "N ↑", W - 50, 40, 20);

  // Legend
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, H, W, KEY);
  ctx.fillStyle = "#0f172a"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.font = "700 24px system-ui, sans-serif"; ctx.fillText(title, 28, H + 40);
  ctx.font = "400 18px system-ui, sans-serif"; ctx.fillStyle = "#64748b"; ctx.textAlign = "right"; ctx.fillText(subtitle, W - 28, H + 40);
  ctx.textAlign = "left"; ctx.fillStyle = "#0f172a"; ctx.font = "700 17px system-ui, sans-serif"; ctx.fillText("LEGEND", 28, H + 78);
  ctx.fillStyle = "#e2e8f0"; ctx.fillRect(110, H + 71, W - 138, 2);
  keyRows.forEach(({ s, name, qty, rolls, rollW }, k) => {
    const c = categoryOf(s.category), ref = isReference(s.category) && s.category !== "cutout";
    const col = k % 2, row = Math.floor(k / 2), x = 28 + col * (W / 2), y = H + 116 + row * 46;
    // the sample: drawn the way it is on the plan
    const sx = x, sy = y - 24, sw = 56, sh = 30;
    ctx.save(); ctx.setLineDash(s.dash && s.dash !== "brick" ? dashArray(s.dash, 4)! : ref ? [10, 7] : []); ctx.lineCap = s.dash === "dotted" ? "round" : "butt";
    if (s.category === "structure") { ctx.fillStyle = "#6b7280"; ctx.fillRect(sx, sy + 9, sw, 12); ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.strokeRect(sx, sy + 9, sw, 12); }
    else if (s.kind === "area") {
      const f = s.fill || (!ref && s.category !== "cutout") ? fillFor(s, products) : null, pat = f ? patterns.get(f.key) : undefined;
      ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 4);
      ctx.fillStyle = pat ?? (ref ? "#ffffff" : c.color + "59"); ctx.fill();
      ctx.strokeStyle = s.color ?? (pat ? "#1f2937" : ref ? "#111827" : c.color); ctx.lineWidth = s.color || s.dash ? 4 : 2.5; ctx.stroke();
    } else if (s.kind === "line") {
      ctx.beginPath(); ctx.moveTo(sx + 2, sy + sh / 2); ctx.lineTo(sx + sw - 2, sy + sh / 2);
      if (s.dash === "brick") strokeBrick(ctx, s.color ?? (ref ? "#7c2d12" : c.color), 5);
      else { ctx.strokeStyle = s.color ?? (ref ? "#111827" : c.color); ctx.lineWidth = ref ? 3 : 6; ctx.stroke(); }
    } else {
      const sy2 = symFor(s);
      if (sy2) {
        // a custom shape, shrunk to fit the sample box
        const ext = Math.max(sy2.w, sy2.h, 0.1), kf = Math.min(sw, sh) / ext;
        ctx.translate(sx + sw / 2, sy + sh / 2); ctx.scale(kf, kf); ctx.lineJoin = "round";
        for (const part of sy2.parts) {
          if (part.kind === "text" || part.kind === "count" || part.pts.length < 2) continue;
          ctx.beginPath(); part.pts.forEach(([px, py], i2) => (i2 ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
          if (part.kind === "area") { ctx.closePath(); ctx.fillStyle = categoryOf(part.category).color + "66"; ctx.fill(); }
          ctx.setLineDash([]); ctx.strokeStyle = part.color ?? "#111827"; ctx.lineWidth = 1.5 / kf; ctx.stroke();
        }
      } else {
        const r0 = 12, cx = sx + sw / 2, cy = sy + sh / 2;
        if (s.category === "tree" || flagOf(s)) drawPlant(ctx, s, cx, cy, r0 * 1.4, 1.6);
        else {
          ctx.beginPath(); ctx.arc(cx, cy, r0, 0, Math.PI * 2); ctx.fillStyle = c.color + "40"; ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = c.color; ctx.stroke();
          ctx.beginPath(); ctx.arc(cx, cy, r0 * 0.45, 0, Math.PI * 2); ctx.fillStyle = c.color; ctx.fill();
        }
      }
    }
    ctx.restore();
    ctx.fillStyle = "#0f172a"; ctx.font = "600 19px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    const label = name.length > 46 ? name.slice(0, 45) + "…" : name;
    ctx.fillText(label, x + 70, y);
    const nameW = ctx.measureText(label).width;
    ctx.fillStyle = "#475569"; ctx.font = "400 18px system-ui, sans-serif";
    const pr = s.items[0] ? products.get(s.items[0].productId) : undefined, per = pr?.name && pr.unit ? perOf({ name: pr.name, unit: pr.unit, draw: pr.draw ?? null }, s.kind) : null;
    const tons = per ? Math.ceil(qty / per.per - 1e-6) : 0;
    if (s.category !== "structure") ctx.fillText(s.kind === "count" ? `× ${Math.round(qty)}` : fmtMeasure(qty, s.kind) + (per && tons ? ` · ${tons} ${per.unit}${tons === 1 ? "" : "s"}` : "") + (rolls.length ? ` · ${rolls.length} roll${rolls.length === 1 ? "" : "s"} ${rollW}' wide: ${rolls.map((l) => `${l}'`).join(", ")}` : ""), x + 80 + nameW, y);
  });
  // Keep it well under what the server takes in one request (6 MB with the drawing itself): lower the quality if a busy
  // satellite or texture picture comes out big.
  try {
    for (const q of [0.86, 0.72, 0.6]) { const url = canvas.toDataURL("image/jpeg", q); if (url.length < 3_000_000) return url; }
    return null;
  } catch { return null; }
}
