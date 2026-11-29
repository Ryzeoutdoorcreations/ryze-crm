/**
 * Ryze's vendors and base-material rules as David gave them on 2026-11-29. Seeded once; edit in Settings > Vendors & materials.
 * - Base: 1 ton of 1/4 minus for every 100 sq ft of turf or pavers.
 * - Infill sand (turf only): sq ft / 25 = bags, rounded down to even bags. Silica or cooling tech, whichever the work order says.
 * - Polymer sand (pavers): 1 bag for every 110 sq ft.
 * "-word" skips lines (removal, demo, and the sand/infill lines themselves, so they don't count twice).
 * Which vendor supplies what is a first guess; David confirms.
 */
const SKIP = "-remov, -demo, -infill, -sand";
export const DEFAULT_VENDORS = [
  { name: "TurfHub", supplies: `turf, putting green, ${SKIP}` },
  { name: "Ewing Landscape Products", supplies: `1/4 minus, base, rock, gravel, decomposed granite, paver, edging, irrigation, ${SKIP}` },
  { name: "Moon Valley Nursery", supplies: "tree, plant, shrub, palm, cactus, sod, -remov, -demo" },
];
export const DEFAULT_MATERIALS = [
  { name: "1/4 minus (base)", matchText: `turf, paver, ${SKIP}`, amount: 1, orderUnit: "ton", perQty: 100, perUnit: "sq ft", rounding: "up", vendor: "Ewing Landscape Products" },
  { name: "Infill sand", matchText: `turf, ${SKIP}`, amount: 1, orderUnit: "bag", perQty: 25, perUnit: "sq ft", rounding: "down", vendor: "TurfHub",
    variants: "cool = Cooling tech infill sand\nsilica = Silica sand infill" },
  { name: "Polymer sand", matchText: `paver, ${SKIP}`, amount: 1, orderUnit: "bag", perQty: 110, perUnit: "sq ft", rounding: "up", vendor: "Ewing Landscape Products" },
];
