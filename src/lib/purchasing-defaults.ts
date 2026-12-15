/**
 * Ryze's vendors and base-material rules as David gave them on 2026-11-29. Seeded once; edit in Settings > Vendors & materials.
 * - Base: 1 ton of 1/4 minus for every 100 sq ft (David 2026-12-15; was 110) of the turf installation and paver installation lines. It's the only
 *   automatic base material (David, 2026-11-29 10:43; the earlier infill and polymer sand rules were turned off).
 * "-word" skips lines; "a & b" needs both words. Only price book items switched to "Order on PO" are ordered at all.
 * Which vendor supplies what is a first guess; David confirms.
 */
/** David 2026-11-29: 1/4 minus comes only from the turf installation and paver installation lines. */
export const BASE_MATCH = "turf & install, paver & install, travertine & install, -remov, -demo";
export const DEFAULT_VENDORS = [
  { name: "TurfHub", supplies: "turf, putting green, infill, -remov, -demo" },
  { name: "Ewing Landscape Products", supplies: "1/4 minus, base, rock, gravel, decomposed granite, paver, edging, irrigation, -remov, -demo" },
  { name: "Moon Valley Nursery", supplies: "tree, plant, shrub, palm, cactus, sod, -remov, -demo" },
];
/**
 * Infill sand (David 2026-12-15): an infill line that says "cool tech" orders T-Cool from TurfHub, one that says "silica"
 * orders standard silica from No Limit Turf. 1 50 lb bag for every 25 sq ft of turf installed, rounded down (David 2026-11-29).
 */
export const INFILL_PER_BAG = 25;
/** Gray polymer sand: 1 bag per 110 sq ft of paver install (David 2026-12-15). */
export const POLY_MATCH = "paver & install, -remov, -demo";
export const POLY_SAND = /poly(mer)?\s*sand/i;
/** Who sells the polymer sand for each paver brand (David 2026-12-15). */
export const POLY_SAND_BRANDS = [
  { word: /phoenix/i, label: "Phoenix Paver", vendor: /no ?limit/i },
  { word: /belgard/i, label: "Belgard", vendor: /ewing/i },
];
export const INFILL_KINDS = [
  { word: /cool ?tech|t-?cool/i, name: "T-Cool infill sand, 50 lb bag", vendor: /turf ?hub/i, vendorName: "TurfHub" },
  { word: /silica/i, name: "Standard silica infill sand, 50 lb bag", vendor: /no ?limit/i, vendorName: "No Limit Turf" },
];
export const DEFAULT_MATERIALS = [
  { name: "1/4 minus (base)", matchText: BASE_MATCH, amount: 1, orderUnit: "ton", perQty: 100, perUnit: "sq ft", rounding: "up", vendor: "Ewing Landscape Products" },
];

/**
 * First guess for "Order on PO" when an item is added (from ArcSite, a file, or by hand without choosing): products
 * yes, unless the name says it's work rather than material. David can change any item in the price book.
 */
export const NOT_ORDERED = /install|demo|removal|remove|labor|labour|prep|grading|support|logistics|terms|maintenance|connection|permit|repair|cleanup|clean-up|haul/i;
export const guessOnPo = (name: string, category: string | null | undefined) => (category ?? "product") !== "service" && !NOT_ORDERED.test(name);
/** Order formulas for new items: infill = sq ft ÷ 25 bags, rounded down (David 2026-11-29); turf = sq ft ÷ 15 lin ft of roll. */
export const guessOrderAs = (name: string) => (/infill/i.test(name) ? { poUnit: "bag", poPer: 25, poOp: "divide", poRounding: "down" }
  // David 2026-12-01: turf by roll length, sq ft ÷ 15 = lin ft, rounded up. Same exclusions as the 20261201180000 migration.
  : /turf/i.test(name) && !/install|remov|demo|sand|cup|flag|kit|maintenance|package|tool|nail|staple|tape|glue|edging/i.test(name)
    ? { poUnit: "lin ft", poPer: 15, poOp: "divide", poRounding: "up" } : {});
