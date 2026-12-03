/**
 * Operations & Logistics by distance (David 2026-12-03). Ryze has two Operations & Logistics items: the standard one
 * and a higher one for clients on the outskirts. A drawing quote picks one by how far the client is from the office,
 * as the crow flies: farther than "ops.farMiles" gets the far item. Settings live in Price book › Operations & Logistics.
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

/** The standard (in town) area drawn in Price book › Operations & Logistics, or null when none is drawn */
export function parseZone(raw: unknown): [number, number][] | null {
  try {
    const v = JSON.parse(String(raw ?? ""));
    const pts = Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length === 2 && p.every((n: unknown) => typeof n === "number" && Number.isFinite(n))) as [number, number][] : [];
    return pts.length >= 3 ? pts.slice(0, 500) : null;
  } catch { return null; }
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
  return { farMiles: Number(farMiles) || 30, zone: parseZone(zone), near, far: far && far.id !== near?.id ? far : null, all: ops };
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

/** The Operations & Logistics item for a client, and why */
export async function opsFor(addr: Addr | null, center: Pt | null) {
  const { farMiles, zone, near, far } = await opsItems();
  if (!far) return { product: near, miles: null as number | null, far: false, byZone: false };
  const c = await clientSpot(addr, center);
  // the drawn in-town area wins; without one, the miles cutoff
  const isFar = c ? (zone ? !inZone(c.at, zone) : c.miles > farMiles) : false;
  return { product: isFar ? far : near, miles: c?.miles ?? null, far: isFar, byZone: !!zone };
}
