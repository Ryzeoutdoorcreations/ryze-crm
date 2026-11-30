/**
 * Sub install rates: find the rate for a contract line on a sub's rate sheet.
 *  1. Linked: David links each price book item (or a line name reps use) to a rate sheet service on
 *     Settings > Crews > Install rate sheets > Link quote items. A linked line always uses that service.
 *  2. Otherwise keywords: a row finds lines by its keywords ("turf", "putting green") as whole words in the line
 *     name; the longest keyword wins, so "turf removal" beats "turf". An exact name match beats any keyword.
 *  - Size tiers (turf 1-1500 / 1501-3000 / 3000+ sq ft) pick the row whose min-max holds the line's quantity.
 *  - Jobs in one of the sheet's out-of-town cities use the out-of-town rate.
 */
import { db } from "./db";

export type RateRow = { id: string; sheetId: string; name: string; service: string; matches: string; productId: string | null; unit: string;
  minQty: number | null; maxQty: number | null; rate: number; rateOutOfTown: number | null; order: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9"']+/g, " ").trim();
export const lineKey = (name: string) => norm(name);
export const keywords = (r: Pick<RateRow, "matches">) => r.matches.split(",").map(norm).filter(Boolean);
export const serviceName = (r: Pick<RateRow, "service" | "name">) => r.service || r.name;

function score(r: RateRow, lineName: string) {
  const n = norm(lineName);
  if (n === norm(r.name) || n === norm(serviceName(r))) return 1000;
  const padded = ` ${n} `;
  return Math.max(0, ...keywords(r).map((k) => (padded.includes(` ${k} `) ? k.length : 0)));
}

export function isOutOfTown(cities: string, city: string | null | undefined) {
  if (!city) return false;
  const c = norm(city);
  return cities.split(",").map(norm).filter(Boolean).some((x) => x === c);
}

/** product id / line name → the service David linked it to. */
export type Links = { byProduct: Map<string, string>; byName: Map<string, string> };
export async function loadLinks(): Promise<Links> {
  const rows = await db.serviceLink.findMany();
  return {
    byProduct: new Map(rows.filter((r) => r.productId).map((r) => [r.productId!, r.service])),
    byName: new Map(rows.filter((r) => r.lineName).map((r) => [r.lineName!, r.service])),
  };
}
export const linkedService = (links: Links, line: { name: string; productId?: string | null }) =>
  (line.productId ? links.byProduct.get(line.productId) : undefined) ?? links.byName.get(lineKey(line.name)) ?? null;

/** The rate (and the row it came from) for one contract line on one sheet, or null when the sheet has nothing for it. */
export function rateFor(rows: RateRow[], line: { name: string; productId?: string | null; quantity: number }, outOfTown: boolean, links?: Links) {
  const linked = links ? linkedService(links, line) : null;
  let best: RateRow[];
  if (linked) {
    // Linked to a service: only that service counts, even if this sub's sheet doesn't have it ("none" = not sub work).
    best = rows.filter((r) => norm(serviceName(r)) === norm(linked));
  } else {
    let top = 0;
    best = [];
    for (const r of rows) {
      const s = score(r, line.name);
      if (s > top) { top = s; best = [r]; } else if (s && s === top) best.push(r);
    }
  }
  if (!best.length) return null;
  const inTier = best.filter((r) => (r.minQty === null || line.quantity >= r.minQty) && (r.maxQty === null || line.quantity <= r.maxQty));
  const row = [...(inTier.length ? inTier : best)].sort((a, b) => a.order - b.order)[0];
  const rate = outOfTown && row.rateOutOfTown !== null ? row.rateOutOfTown : row.rate;
  return { row, rate, outOfTown: outOfTown && row.rateOutOfTown !== null, linked: !!linked };
}

export const toRateRow = (r: { id: string; sheetId: string; name: string; service: string; matches: string; productId: string | null; unit: string;
  minQty: unknown; maxQty: unknown; rate: unknown; rateOutOfTown: unknown; order: number }): RateRow => ({
  ...r, minQty: r.minQty === null ? null : Number(r.minQty), maxQty: r.maxQty === null ? null : Number(r.maxQty),
  rate: Number(r.rate), rateOutOfTown: r.rateOutOfTown === null ? null : Number(r.rateOutOfTown) });

/** The service list for pickers: every service on any sheet, in sheet order. */
export async function allServices() {
  const rows = await db.installRate.findMany({ orderBy: [{ sheet: { order: "asc" } }, { order: "asc" }], select: { name: true, service: true } });
  return [...new Set(rows.map(serviceName))];
}
