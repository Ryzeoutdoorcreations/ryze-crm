/**
 * Operations & Logistics by distance (David 2026-12-03). Ryze has two Operations & Logistics items: the standard one
 * and a higher one for clients on the outskirts. A drawing quote picks one by how far the client is from the office,
 * as the crow flies: farther than "ops.farMiles" gets the far item. Settings live in Price book › Operations & Logistics.
 * The same in-town / out-of-town test raises customer prices on out-of-town jobs (src/lib/out-of-town.ts, David 2026-12-09).
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { locate, miles, spotFor, type Addr } from "./geo";
import { OPS_ITEM, type Pt } from "./site-drawing";

/** Used when the office address can't be found (Chandler) */
const OFFICE_FALLBACK = { lat: 33.3062, lng: -111.8413 };

/** "190 E Corporate Pl, Suite 4, Chandler, AZ 85225" → street, city, state, zip */
export function parseAddress(s: string): Addr {
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  const last = parts.at(-1) ?? "", m = last.match(/([A-Za-z]{2})\s*(\d{5})?/);
  return { street: parts[0] ?? null, city: parts.length >= 3 ? parts.at(-2)! : null, state: m?.[1] ?? "AZ", zip: m?.[2] ?? null };
}

export type ZoneArea = { kind: "near" | "far"; pts: [number, number][] };
/** The areas drawn in Price book › Operations & Logistics: in-town (near) and out-of-town (far) areas, and what everywhere else gets */
export type Zones = { areas: ZoneArea[]; outside: "near" | "far" };
const cleanPts = (v: unknown) => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length === 2 && p.every((n: unknown) => typeof n === "number" && Number.isFinite(n))) as [number, number][] : []).slice(0, 500);
/** Reads the saved areas; an old single outline is one in-town area. Null when no area is drawn. */
export function parseZones(raw: unknown): Zones | null {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw || "null") : raw;
    if (Array.isArray(v)) { const pts = cleanPts(v); return pts.length >= 3 ? { areas: [{ kind: "near", pts }], outside: "far" } : null; }
    if (!v || typeof v !== "object") return null;
    const r = v as { areas?: unknown; outside?: unknown };
    const areas = (Array.isArray(r.areas) ? r.areas : []).slice(0, 50).flatMap((a): ZoneArea[] => {
      const pts = cleanPts((a as { pts?: unknown })?.pts);
      return pts.length >= 3 ? [{ kind: (a as { kind?: unknown }).kind === "far" ? "far" : "near", pts }] : [];
    });
    return areas.length ? { areas, outside: r.outside === "near" ? "near" : "far" } : null;
  } catch { return null; }
}
/** Out of town? Inside an out-of-town area wins, then an in-town area, then what everywhere else gets */
export function isFarAt(pt: { lat: number; lng: number }, z: Zones) {
  if (z.areas.some((a) => a.kind === "far" && inZone(pt, a.pts))) return true;
  if (z.areas.some((a) => a.kind === "near" && inZone(pt, a.pts))) return false;
  return z.outside === "far";
}
/** Ray casting: is the point inside the outline? */
export function inZone(pt: { lat: number; lng: number }, zone: [number, number][]) {
  let inside = false;
  for (let i = 0, j = zone.length - 1; i < zone.length; j = i++) {
    const [yi, xi] = zone[i], [yj, xj] = zone[j];
    if ((yi > pt.lat) !== (yj > pt.lat) && pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The two items (standard and far) and the cutoff. The far item is the picked one, else the priciest Operations & Logistics item. */
export async function opsItems() {
  const [farMiles, nearId, farId, zone, list] = await Promise.all([getSetting("ops.farMiles"), getSetting("ops.nearId"), getSetting("ops.farId"), getSetting("ops.zone"),
    db.product.findMany({ where: { active: true, name: { contains: "logistics", mode: "insensitive" } }, orderBy: { price: "asc" } })]);
  const ops = list.filter((p) => OPS_ITEM.test(p.name));
  const near = ops.find((p) => p.id === nearId) ?? ops[0] ?? null;
  const far = ops.find((p) => p.id === farId) ?? (ops.length > 1 ? ops.at(-1)! : null);
  return { farMiles: Number(farMiles) || 30, zones: parseZones(zone), near, far: far && far.id !== near?.id ? far : null, all: ops };
}

/** Where the client is and how far from the office: their address when it can be found, else where the drawing's map is */
export async function clientSpot(addr: Addr | null, center: Pt | null): Promise<{ at: { lat: number; lng: number }; miles: number } | null> {
  const office = parseAddress(String(await getSetting("company.address")));
  const want = [office, ...(addr?.street || addr?.city ? [addr] : [])];
  const spots = await locate(want, 2).catch(() => new Map());
  const o = spotFor(spots, office) ?? OFFICE_FALLBACK;
  const c = addr && (addr.street || addr.city) ? spotFor(spots, addr) : null;
  const at = c ?? (center ? { lat: center[0], lng: center[1] } : null);
  return at ? { at, miles: miles(o, at) } : null;
}

/** Is the client out of town? The areas drawn on the map win; with none drawn, past ops.farMiles from the office. Unknown spot = in town. */
export async function outOfTownAt(addr: Addr | null, center: Pt | null) {
  const [farMiles, zone] = await Promise.all([getSetting("ops.farMiles"), getSetting("ops.zone")]);
  const zones = parseZones(zone), c = await clientSpot(addr, center);
  const far = c ? (zones ? isFarAt(c.at, zones) : c.miles > (Number(farMiles) || 30)) : false;
  return { far, miles: c?.miles ?? null, byZone: !!zones, found: !!c };
}

/** The Operations & Logistics item for a client, and why */
export async function opsFor(addr: Addr | null, center: Pt | null) {
  const { near, far } = await opsItems();
  const t = await outOfTownAt(addr, center);
  // out-of-town prices (src/lib/out-of-town.ts) use the same test, even when there's only one Operations & Logistics item
  return { product: t.far && far ? far : near, miles: t.miles, far: t.far, byZone: t.byZone };
}
