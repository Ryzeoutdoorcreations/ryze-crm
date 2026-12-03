/**
 * Reads outlines exported from the Moasure app (how Ryze measures yards, David 2026-12-03) so they can be placed on a
 * site drawing. Runs in the browser. Moasure exports (File > Export, then share or save):
 *  - DXF (CAD): polylines and lines, in the units picked at export ($INSUNITS when present)
 *  - CSV: one row per point with X, Y (and Z), plus Path Number when "Path Number" is ticked
 *  - KML: real map coordinates (Moasure 2 with a georeferenced measurement), placed exactly where they are
 * DXF and CSV are flat measurements with no location: the rep lines them up on the satellite map.
 */
import type { Pt } from "./site-drawing";

export type FlatPath = { name: string; points: [number, number][]; closed: boolean };
export type Imported =
  | { kind: "flat"; paths: FlatPath[]; unit: Unit | null } // x/y in `unit` (null = the file doesn't say)
  | { kind: "geo"; paths: { name: string; points: Pt[]; closed: boolean }[] };
export type Unit = "ft" | "in" | "m" | "cm" | "mm";
export const UNIT_FT: Record<Unit, number> = { ft: 1, in: 1 / 12, m: 3.280839895, cm: 0.03280839895, mm: 0.003280839895 };

const near = (a: [number, number], b: [number, number], tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
/** Drops a repeated last point that closes the shape (we close areas ourselves) and repeats in a row. */
function tidy(points: [number, number][], tol: number): { points: [number, number][]; closedByPoint: boolean } {
  const out: [number, number][] = [];
  for (const p of points) if (!out.length || !near(out[out.length - 1], p, tol)) out.push(p);
  const closedByPoint = out.length > 3 && near(out[0], out[out.length - 1], tol);
  if (closedByPoint) out.pop();
  return { points: out, closedByPoint };
}

export function parseDxf(text: string): Imported {
  const lines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i].trim()), lines[i + 1].trim()]);
  const UNITS: Record<number, Unit> = { 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" };
  let unit: Unit | null = null;
  const hi = pairs.findIndex(([c, v]) => c === 9 && v === "$INSUNITS");
  if (hi >= 0 && pairs[hi + 1]?.[0] === 70) unit = UNITS[Number(pairs[hi + 1][1])] ?? null;

  const start = pairs.findIndex(([c, v], i) => c === 2 && v === "ENTITIES" && pairs[i - 1]?.[1] === "SECTION");
  const paths: FlatPath[] = [];
  const segs: [[number, number], [number, number]][] = [];
  let i = start >= 0 ? start + 1 : 0;
  // Each entity runs from its "0" code to the next "0" code.
  const entity = () => { const e: [number, string][] = [pairs[i]]; i++; while (i < pairs.length && pairs[i][0] !== 0) { e.push(pairs[i]); i++; } return e; };
  const xy = (e: [number, string][], xc: number, yc: number) => {
    const xs = e.filter(([c]) => c === xc).map(([, v]) => Number(v)), ys = e.filter(([c]) => c === yc).map(([, v]) => Number(v));
    return xs.map((x, k) => [x, ys[k]] as [number, number]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  };
  const layer = (e: [number, string][]) => e.find(([c]) => c === 8)?.[1] ?? "";
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c !== 0) { i++; continue; }
    if (v === "ENDSEC" || v === "EOF") break;
    if (v === "LWPOLYLINE") {
      const e = entity();
      const flags = Number(e.find(([k]) => k === 70)?.[1] ?? 0);
      paths.push({ name: layer(e), points: xy(e, 10, 20), closed: (flags & 1) === 1 });
    } else if (v === "POLYLINE") {
      const e = entity();
      const flags = Number(e.find(([k]) => k === 70)?.[1] ?? 0);
      const pts: [number, number][] = [];
      while (i < pairs.length && pairs[i][1] === "VERTEX") { const vx = entity(); pts.push(...xy(vx, 10, 20).slice(0, 1)); }
      if (pairs[i]?.[1] === "SEQEND") entity();
      if (!(flags & 16) && !(flags & 64)) paths.push({ name: layer(e), points: pts, closed: (flags & 1) === 1 }); // skip 3D meshes
    } else if (v === "LINE") {
      const e = entity();
      const a = xy(e, 10, 20)[0], b = xy(e, 11, 21)[0];
      if (a && b) segs.push([a, b]);
    } else entity();
  }
  // Loose LINEs: chain end to end into paths.
  const span = Math.max(1e-9, ...segs.flatMap(([a, b]) => [Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0]), Math.abs(b[1])]));
  const tol = span * 1e-6 + 1e-6;
  while (segs.length) {
    const [a, b] = segs.shift()!;
    const chain: [number, number][] = [a, b];
    for (let grew = true; grew;) {
      grew = false;
      for (let k = 0; k < segs.length; k++) {
        const [p, q] = segs[k], end = chain[chain.length - 1], head = chain[0];
        if (near(end, p, tol)) chain.push(q); else if (near(end, q, tol)) chain.push(p);
        else if (near(head, q, tol)) chain.unshift(p); else if (near(head, p, tol)) chain.unshift(q);
        else continue;
        segs.splice(k, 1); grew = true; break;
      }
    }
    paths.push({ name: "", points: chain, closed: false });
  }
  return { kind: "flat", unit, paths: finish(paths) };
}

function finish(paths: FlatPath[]): FlatPath[] {
  const all = paths.flatMap((p) => p.points);
  const span = all.length ? Math.max(...all.map(([x]) => x)) - Math.min(...all.map(([x]) => x)) + Math.max(...all.map(([, y]) => y)) - Math.min(...all.map(([, y]) => y)) : 1;
  return paths.map((p, n) => {
    const t = tidy(p.points, span * 1e-5);
    return { name: p.name && !/^0$/.test(p.name) ? p.name : `Outline ${n + 1}`, points: t.points, closed: (p.closed || t.closedByPoint) && t.points.length >= 3 };
  }).filter((p) => p.points.length >= 2);
}

/** Moasure CSV: X, Y (Z) columns, grouped by "Path Number" when the column is there. */
export function parseCsv(text: string): Imported {
  const rows = text.split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""))).filter((r) => r.some(Boolean));
  if (!rows.length) return { kind: "flat", unit: null, paths: [] };
  const head = rows[0].map((h) => h.toLowerCase());
  const hasHead = head.some((h) => /[a-z]/.test(h) && !/^-?[\d.]+(e-?\d+)?$/.test(h));
  const col = (re: RegExp) => (hasHead ? head.findIndex((h) => re.test(h)) : -1);
  let xi = col(/^x\b|^x\s*\(|easting/), yi = col(/^y\b|^y\s*\(|northing/);
  const pi = col(/path\s*(number|no|#|id)/), ti = col(/path\s*type/), ui = [xi, yi].map((k) => (k >= 0 ? head[k] : "")).join(" ");
  const body = hasHead ? rows.slice(1) : rows;
  if (xi < 0 || yi < 0) {
    // No headings: the first two number columns (after a point number, when the first column counts up 1, 2, 3).
    const nums = body[0]?.map((c, k) => (c !== "" && Number.isFinite(Number(c)) ? k : -1)).filter((k) => k >= 0) ?? [];
    const counting = nums.length >= 3 && body.slice(0, 3).every((r, n) => Number(r[nums[0]]) === n + 1 || Number(r[nums[0]]) === n);
    [xi, yi] = counting ? [nums[1], nums[2]] : [nums[0], nums[1]];
  }
  const unit: Unit | null = /\(m\)|\bm\b|metre|meter/.test(ui) ? "m" : /\(ft\)|feet|\bft\b/.test(ui) ? "ft" : /\(in\)|inch/.test(ui) ? "in" : null;
  const groups = new Map<string, [number, number][]>();
  for (const r of body) {
    const x = Number(r[xi]), y = Number(r[yi]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || r[xi] === "" || r[yi] === "") continue;
    if (ti >= 0 && /null|ignore/i.test(r[ti] ?? "")) continue;
    const key = pi >= 0 ? r[pi] || "1" : "1";
    groups.set(key, [...(groups.get(key) ?? []), [x, y]]);
  }
  return { kind: "flat", unit, paths: finish([...groups.entries()].map(([k, points]) => ({ name: groups.size > 1 ? `Path ${k}` : "", points, closed: false }))) };
}

/** KML from Moasure 2: real latitude/longitude, so no lining up needed. */
export function parseKml(text: string): Imported {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const paths: { name: string; points: Pt[]; closed: boolean }[] = [];
  doc.querySelectorAll("Placemark").forEach((pm, n) => {
    const name = pm.querySelector("name")?.textContent?.trim() || `Outline ${n + 1}`;
    pm.querySelectorAll("Polygon outerBoundaryIs coordinates, Polygon > coordinates, LineString coordinates, LinearRing coordinates").forEach((c) => {
      const closed = !!c.closest("Polygon") || !!c.closest("LinearRing");
      const pts = (c.textContent ?? "").trim().split(/\s+/).map((t) => t.split(",").map(Number)).filter((a) => a.length >= 2 && a.every(Number.isFinite)).map(([lng, lat]) => [lat, lng] as Pt);
      const t = tidy(pts as unknown as [number, number][], 1e-9);
      if (t.points.length >= 2) paths.push({ name, points: t.points as unknown as Pt[], closed: (closed || t.closedByPoint) && t.points.length >= 3 });
    });
  });
  return { kind: "geo", paths };
}

export function parseMoasure(fileName: string, text: string): Imported {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "kml" || /^\s*<\?xml|<kml/i.test(text.slice(0, 200))) return parseKml(text);
  if (ext === "dxf" || /^\s*0\s*\r?\n\s*SECTION/.test(text.slice(0, 100))) return parseDxf(text);
  return parseCsv(text);
}

/**
 * Puts flat outlines (in feet) on the map: centered on `center`, turned `deg` degrees clockwise.
 * Every path keeps its place relative to the others.
 */
export function placeFlat(paths: { points: [number, number][] }[], center: Pt, deg: number, scaleFt = 1): Pt[][] {
  const all = paths.flatMap((p) => p.points);
  if (!all.length) return paths.map(() => []);
  const cx = (Math.min(...all.map(([x]) => x)) + Math.max(...all.map(([x]) => x))) / 2;
  const cy = (Math.min(...all.map(([, y]) => y)) + Math.max(...all.map(([, y]) => y))) / 2;
  const a = (-deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const R = 6378137, k = Math.cos((center[0] * Math.PI) / 180);
  return paths.map((p) => p.points.map(([x, y]) => {
    const dx = (x - cx) * scaleFt / 3.280839895, dy = (y - cy) * scaleFt / 3.280839895;
    const ex = dx * cos - dy * sin, ny = dx * sin + dy * cos;
    return [center[0] + (ny / R) * 180 / Math.PI, center[1] + (ex / (R * k)) * 180 / Math.PI] as Pt;
  }));
}
