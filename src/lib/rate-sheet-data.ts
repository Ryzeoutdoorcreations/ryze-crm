/**
 * Ryze's two sub install rate sheets as David sent them (2026-11-29): "Luxury" and "Subcontractor".
 * Loaded once by the seed into empty sheets; after that they're edited in Settings > Crews > Install rate sheets.
 * Each row: [service, keywords, unit, min qty, max qty, in valley, out of town].
 */
type Row = [string, string, string, number | null, number | null, number, number];

const TURF = "turf, artificial turf, artificial grass, synthetic turf, synthetic grass";
const OUT_OF_TOWN_BASE = "Tucson, Tuscon, Prescott, Show Low, Showlow, Eloy, Arizona City, Az City, Wickenburg, Wickenburge";

const luxury: Row[] = [
  ["Turf installation (1-1500 sq ft)", TURF, "sq ft", 0, 1500, 1.85, 2.85],
  ["Turf installation (1501-3000 sq ft)", TURF, "sq ft", 1500.01, 3000, 1.70, 2.70],
  ["Turf installation (3000+ sq ft)", TURF, "sq ft", 3000.01, null, 1.55, 2.55],
  ["Putting green installation", "putting green, putting greens, golf green", "sq ft", null, null, 2.25, 3.25],
  ["Paver installation", "paver, pavers, paver patio, paver walkway, paver driveway", "sq ft", null, null, 3.15, 4.15],
  ["Travertine installation", "travertine", "sq ft", null, null, 3.50, 4.50],
  ["Coping", "coping", "lin ft", null, null, 6.00, 7.00],
  ["Weston or Easton stone block (per lin ft, each row)", "weston, easton, stone block, seat wall", "lin ft", null, null, 2.75, 3.75],
  ["Paver edging / paver border", "paver edging, paver border, paver edge, border", "lin ft", null, null, 3.50, 4.50],
  ["Metal edging", "metal edging, steel edging, metal edge, aluminum edging", "lin ft", null, null, 4.00, 5.00],
  ["Gravel installation (per ton)", "gravel, rock, decomposed granite, river rock, crushed granite", "ton", null, null, 40.00, 50.00],
  ["Polytube irrigation", "polytube, poly, drip, drip irrigation, poly tube", "lin ft", null, null, 3.25, 3.75],
  ["PVC irrigation", "pvc, pvc irrigation, sprinkler, sprinklers", "lin ft", null, null, 5.00, 6.00],
  ["Drainage pipe / French drain", "drain, drainage, french drain, drain pipe", "lin ft", null, null, 3.25, 4.00],
  ["Stump removal (12\"-36\" diameter)", "stump, stump removal", "ea", null, null, 350.00, 350.00],
  ["Stump removal (37\"-60\" diameter)", "large stump", "ea", null, null, 450.00, 450.00],
  ["Bush removal (per bush)", "bush removal, shrub removal, bush, shrub", "ea", null, null, 25.00, 30.00],
  ["Gravel or grass removal", "gravel removal, grass removal, rock removal, sod removal, grass demo", "sq ft", null, null, 1.00, 2.00],
  ["Concrete / paver removal (up to 4\")", "concrete removal, paver removal, concrete demo, demo concrete, demolition", "sq ft", null, null, 2.00, 3.00],
  ["Concrete / paver border removal (up to 4\")", "border removal, curb removal, edging removal", "lin ft", null, null, 2.00, 3.00],
  ["Artificial turf removal and disposal", "turf removal, artificial turf removal", "sq ft", null, null, 1.00, 1.50],
  ["Outdoor lighting install (per fixture)", "light, lights, lighting, landscape lighting, fixture", "ea", null, null, 40.00, 45.00],
  ["Poor access fee", "poor access, access fee", "ea", null, null, 250.00, 300.00],
  ["BBQ build (per lin ft)", "bbq, barbecue, bbq island, grill island, outdoor kitchen", "lin ft", null, null, 100.00, 150.00],
  ["Clean up", "clean up, cleanup, clean-up", "ea", null, null, 350.00, 350.00],
  ["Stucco 3 ft 8x8x16 block wall", "3 ft block, 3ft block, 3' block, short block wall", "lin ft", null, null, 25.00, 35.00],
  ["Stucco 6 ft block wall", "6 ft block, 6ft block, 6' block, block wall", "lin ft", null, null, 40.00, 50.00],
  ["Stucco block columns", "column, columns, pillar, block column", "ea", null, null, 60.00, 80.00],
  ["Stack stone", "stack stone, stacked stone, stone veneer", "sq ft", null, null, 6.00, 6.00],
];

const sub: Row[] = [
  ["Turf installation (1-1500 sq ft)", TURF, "sq ft", 0, 1500, 1.60, 2.60],
  ["Turf installation (1501-3000 sq ft)", TURF, "sq ft", 1500.01, 3000, 1.45, 2.45],
  ["Turf installation (3000+ sq ft)", TURF, "sq ft", 3000.01, null, 1.30, 2.30],
  ["Putting green installation", "putting green, putting greens, golf green", "sq ft", null, null, 2.00, 3.00],
  ["Paver installation", "paver, pavers, paver patio, paver walkway, paver driveway", "sq ft", null, null, 2.90, 3.90],
  ["Travertine installation", "travertine", "sq ft", null, null, 3.25, 4.25],
  ["Coping", "coping", "lin ft", null, null, 5.00, 6.00],
  ["Weston or Easton stone block (per lin ft, each row)", "weston, easton, stone block, seat wall", "lin ft", null, null, 2.50, 3.50],
  ["Paver edging / paver border", "paver edging, paver border, paver edge, border", "lin ft", null, null, 3.25, 4.25],
  ["Metal edging", "metal edging, steel edging, metal edge, aluminum edging", "lin ft", null, null, 3.00, 3.00],
  ["Gravel installation (per ton)", "gravel, rock, decomposed granite, river rock, crushed granite", "ton", null, null, 35.00, 35.00],
  ["Polytube irrigation", "polytube, poly, drip, drip irrigation, poly tube", "lin ft", null, null, 3.00, 3.50],
  ["PVC irrigation", "pvc, pvc irrigation, sprinkler, sprinklers", "lin ft", null, null, 4.00, 4.75],
  ["Drainage pipe / French drain", "drain, drainage, french drain, drain pipe", "lin ft", null, null, 3.00, 3.50],
  ["Stump removal (12\"-36\" diameter)", "stump, stump removal", "ea", null, null, 350.00, 350.00],
  ["Stump removal (37\"-60\" diameter)", "large stump", "ea", null, null, 450.00, 450.00],
  ["Bush removal (per bush)", "bush removal, shrub removal, bush, shrub", "ea", null, null, 20.00, 20.00],
  ["Gravel or grass removal", "gravel removal, grass removal, rock removal, sod removal, grass demo", "sq ft", null, null, 0.75, 1.00],
  ["Concrete / paver removal (up to 4\")", "concrete removal, paver removal, concrete demo, demo concrete, demolition", "sq ft", null, null, 1.75, 1.00],
  ["Concrete / paver border removal (up to 4\")", "border removal, curb removal, edging removal", "lin ft", null, null, 1.75, 2.75],
  ["Artificial turf removal and disposal", "turf removal, artificial turf removal", "sq ft", null, null, 0.75, 1.00],
  ["Outdoor lighting install (per fixture)", "light, lights, lighting, landscape lighting, fixture", "ea", null, null, 35.00, 40.00],
  ["Poor access fee", "poor access, access fee", "ea", null, null, 250.00, 250.00],
  ["Will call pickup and delivery to jobsite (one per install)", "will call, pickup, material pickup", "ea", null, null, 100.00, 100.00],
];

export const RATE_SHEETS = [
  { id: "ratesheet_1", name: "Luxury", outOfTownCities: `${OUT_OF_TOWN_BASE}, Casa Grande, Florence`, rows: luxury },
  { id: "ratesheet_2", name: "Subcontractor", outOfTownCities: OUT_OF_TOWN_BASE, rows: sub },
];

/** The service a sheet row belongs to: turf's size tiers share "Turf installation". */
export const serviceOf = (name: string) => name.replace(/ \((?:1-1500|1501-3000|3000\+) sq ft\)$/, "");

/**
 * Pricing Tier 1: Ryze's standard subcontractor payout sheet, "Approved December 1, 2026" (David's PDF, 2026-12-01).
 * Replaces the rows of the old "Subcontractor" sheet (ratesheet_2), which is renamed "Pricing Tier 1".
 * Each row: [name as on the sheet, service, match words, unit, min qty, max qty, local, out of town].
 * The service keeps the old name where the job is the same, so price book "Install labor" links keep working.
 */
type TierRow = [string, string, string, string, number | null, number | null, number, number];
export const TIER1_ID = "ratesheet_2";
export const TIER1_NAME = "Pricing Tier 1";
export const TIER1_ROWS: TierRow[] = [
  // 01 Demolition & site preparation
  ["Artificial Turf Removal (removal and disposal)", "Artificial turf removal and disposal", "turf removal, artificial turf removal", "sq ft", null, null, 0.75, 1.00],
  ["Concrete/Paver Demolition (up to 4 in. thick; disposal furnished)", "Concrete / paver removal (up to 4\")", "concrete removal, paver removal, concrete demo, demo concrete, concrete/paver demo, paver demo", "sq ft", null, null, 1.75, 2.75],
  ["Grass Removal (disposal furnished)", "Grass removal", "grass removal, sod removal, grass demo", "sq ft", null, null, 0.75, 1.00],
  ["Gravel Removal (disposal furnished)", "Gravel removal", "gravel removal, rock removal", "sq ft", null, null, 0.75, 1.00],
  ["Concrete/Paver Border Removal (up to 4 in. thick; disposal furnished)", "Concrete / paver border removal (up to 4\")", "border removal, curb removal, edging removal, paver border removal", "lin ft", null, null, 1.75, 2.75],
  ["Stump Removal (12–36 in.)", "Stump removal (12\"-36\" diameter)", "stump, stump removal", "ea", null, null, 350, 350],
  ["Stump Removal (37–60 in.)", "Stump removal (37\"-60\" diameter)", "large stump", "ea", null, null, 450, 450],
  ["Bush Removal", "Bush removal (per bush)", "bush removal, shrub removal", "ea", null, null, 20, 20],
  ["Additional Ground Prep (only when additional preparation is required)", "Additional ground prep", "ground prep, additional prep", "sq ft", null, null, 0.90, 1.50],
  // 02 Artificial turf & putting greens (total turf area sets the rate; base, nails, infill and brushing included)
  ["Turf Installation: 1–1,500 SQFT", "Turf installation", "turf, artificial turf, artificial grass, synthetic turf, synthetic grass, turf installation", "sq ft", 0, 1500, 1.60, 2.60],
  ["Turf Installation: 1,501–3,000 SQFT", "Turf installation", "turf, artificial turf, artificial grass, synthetic turf, synthetic grass, turf installation", "sq ft", 1500.01, 3000, 1.45, 2.45],
  ["Turf Installation: 3,001+ SQFT", "Turf installation", "turf, artificial turf, artificial grass, synthetic turf, synthetic grass, turf installation", "sq ft", 3000.01, null, 1.30, 2.30],
  ["Putting Green Installation (cup/flag installation included)", "Putting green installation", "putting green, putting greens, golf green, putting green installation, putting green install", "sq ft", null, null, 2.00, 3.00],
  // 03 Pavers, travertine & concrete
  ["Standard Paver Installation (ABC and sand-set base; mortar bonding)", "Paver installation", "paver, pavers, paver patio, paver walkway, paver driveway, paver installation", "sq ft", null, null, 2.90, 3.90],
  ["Travertine Installation (mortar bonding at edges)", "Travertine installation", "travertine", "sq ft", null, null, 3.25, 4.25],
  ["Coping Installation (thinset and grout included)", "Coping", "coping", "lin ft", null, null, 5.00, 6.00],
  ["Paver Veneer Installation", "Paver veneer installation", "veneer, paver veneer", "sq ft", null, null, 2.90, 3.90],
  ["2x2 Belgard Stepper Installation", "2x2 Belgard stepper installation", "stepper, stepping stone, 24x24, 2x2", "ea", null, null, 20, 30],
  ["4-inch Concrete Pour (sub supplies labor and materials)", "4-inch concrete pour", "concrete pour, concrete slab, 4 inch concrete, 4\" concrete", "sq ft", null, null, 10, 10],
  // 04 Walls, borders & edging
  ["Weston/Easton Stone Wall (per lin ft, each row; caps included)", "Weston or Easton stone block (per lin ft, each row)", "weston, easton, stone block, seat wall", "lin ft", null, null, 2.50, 3.50],
  ["Belgard Melville Wall (per lin ft, each row; caps included)", "Belgard Melville wall (per lin ft, each row)", "melville", "lin ft", null, null, 2.50, 3.50],
  ["Paver Border (all manufacturers)", "Paver edging / paver border", "paver edging, paver border, paver edge, border", "lin ft", null, null, 3.25, 4.25],
  ["Metal Edging", "Metal edging", "metal edging, steel edging, metal edge, aluminum edging", "lin ft", null, null, 3.00, 3.00],
  // 05 Gravel, plants & trees
  ["Gravel Installation (actual installed tonnage)", "Gravel installation (per ton)", "gravel, rock, decomposed granite, river rock, crushed granite", "ton", null, null, 35, 35],
  ["5-Gallon Plant/Shrub Installation (drip emitter hookup included)", "5-gallon plant/shrub installation", "5 gallon, 5 gal, 5-gallon, plant, shrub", "ea", null, null, 25, 35],
  ["15-Gallon Tree Installation (drip emitter hookup included)", "15-gallon tree installation", "15 gallon, 15 gal, 15-gallon, tree install, tree planting", "ea", null, null, 45, 55],
  // 06 Irrigation & drainage
  ["Polytube Irrigation (trenching, backfill, connection; new valve separate)", "Polytube irrigation", "polytube, poly, drip, drip irrigation, poly tube", "lin ft", null, null, 3.00, 3.50],
  ["PVC Irrigation (trenching, backfill, connection; new valve separate)", "PVC irrigation", "pvc, pvc irrigation, sprinkler, sprinklers", "lin ft", null, null, 4.00, 4.75],
  ["Drain Pipe Installation (trenching, backfill, catch basins, release valves)", "Drainage pipe / French drain", "drain, drainage, french drain, drain pipe", "lin ft", null, null, 3.00, 3.50],
  ["New Irrigation Valve Installation", "New irrigation valve installation", "valve, irrigation valve", "ea", null, null, 45, 55],
  ["Hunter Irrigation Timer Installation (mounting, wiring, programming)", "Hunter irrigation timer installation", "timer, hunter, irrigation controller", "ea", null, null, 50, 50],
  // 07 Landscape lighting
  ["Landscape Lighting, all fixture types (transformer, wire, trenching, backfill)", "Outdoor lighting install (per fixture)", "light, lights, lighting, landscape lighting, fixture", "ea", null, null, 35, 40],
  // 08 Pergolas & accessories (labor and materials included; electrical quoted separately)
  ["Lattice Top Pergola (posts and attachment; labor and materials)", "Lattice top pergola", "lattice, lattice top", "sq ft", null, null, 28, 28],
  ["Solid Top Pergola (posts and attachment; labor and materials)", "Solid top pergola", "solid top, solid top pergola", "sq ft", null, null, 28, 28],
  ["Ceiling Fan Installation", "Ceiling fan installation", "fan, ceiling fan, fan kit, light & fan", "ea", null, null, 250, 250],
  ["4-inch Recessed Light Installation", "4-inch recessed light installation", "recessed, recessed light, can light", "ea", null, null, 250, 250],
  // 09 Outdoor kitchens & fire features
  ["Outdoor Kitchen Island (per lin ft; labor and materials; appliances in-house)", "BBQ build (per lin ft)", "bbq, barbecue, bbq island, grill island, outdoor kitchen, kitchen island", "lin ft", null, null, 300, 300],
  ["4x4 Stone Fire Pit (Ryze supplies materials)", "4x4 stone fire pit", "fire pit, firepit", "ea", null, null, 200, 250],
  // 10 Sport courts (coating/striping included; equipment excluded; labor and materials)
  ["Non-Post-Tension Sport Court", "Non-post-tension sport court", "sport court, basketball court, pickleball", "ea", null, null, 19900, 19900],
  ["Post-Tension Sport Court (30 x 60 ft)", "Post-tension sport court", "post-tension, post tension", "ea", null, null, 26000, 26000],
  ["Custom Court Logo", "Custom court logo", "court logo, logo", "ea", null, null, 500, 500],
  // 11 Additional fees & services
  ["Poor Access Fee (per job)", "Poor access fee", "poor access, access fee", "ea", null, null, 250, 250],
  ["Will Call Pickup & Delivery (one payout per installation)", "Will call pickup and delivery to jobsite (one per install)", "will call, pickup, material pickup", "ea", null, null, 100, 100],
];

/**
 * Pricing Tier 2: Ryze's luxury subcontractor payout sheet, "Approved pricing, December 1, 2026" (David's PDF, 2026-12-01).
 * Replaces the rows of the old "Luxury" sheet (ratesheet_1), which is renamed "Pricing Tier 2".
 * Same services and match words as Tier 1, in the same order, with the luxury prices [local, out of town];
 * plus the masonry, stucco and specialty services only this sheet has. French drain is paid as drain pipe (same row).
 * Routine cleanup is included on this sheet, so the old "Clean up" row is gone.
 */
export const TIER2_ID = "ratesheet_1";
export const TIER2_NAME = "Pricing Tier 2";
const TIER2_PRICES: [number, number][] = [
  // 01 Demolition & site preparation
  [1.00, 1.50], [2.00, 3.00], [1.00, 2.00], [1.00, 2.00], [2.00, 3.00], [350, 350], [450, 450], [25, 30], [0.90, 1.50],
  // 02 Turf & putting greens
  [1.85, 2.85], [1.70, 2.70], [1.55, 2.55], [2.25, 3.25],
  // 03 Pavers, travertine & concrete
  [3.15, 4.15], [3.50, 4.50], [6.00, 7.00], [3.15, 4.15], [25, 35], [10, 10],
  // 04 Walls, borders & edging
  [2.75, 3.75], [2.75, 3.75], [3.50, 4.50], [4.00, 5.00],
  // 05 Gravel, plants & trees
  [40, 50], [25, 35], [45, 55],
  // 06 Irrigation & drainage
  [3.25, 3.75], [5.00, 6.00], [3.25, 4.00], [45, 55], [50, 50],
  // 07 Landscape lighting
  [40, 45],
  // 08 Pergolas & accessories
  [28, 28], [28, 28], [250, 250], [250, 250],
  // 09 Outdoor kitchens & fire features
  [300, 300], [200, 250],
  // 10 Sport courts
  [19900, 19900], [26000, 26000], [500, 500],
  // 11 Additional fees & services
  [250, 250], [100, 100],
];
if (TIER2_PRICES.length !== TIER1_ROWS.length) throw new Error("Tier 2 prices must line up with Tier 1 rows");
export const TIER2_ROWS: TierRow[] = [
  ...TIER1_ROWS.map(([name, service, matches, unit, min, max], i): TierRow => [name, service, matches, unit, min, max, ...TIER2_PRICES[i]]),
  // 12 Masonry, stucco & specialty services (Ryze supplies materials); services keep the old Luxury names
  ["3 FT CMU Block Wall (8x8x16; footing, rebar and grout labor included)", "Stucco 3 ft 8x8x16 block wall", "3 ft block, 3ft block, 3' block, short block wall, 3 ft cmu, 3ft cmu", "lin ft", null, null, 25, 35],
  ["6 FT CMU Block Wall (footing, rebar and grout labor included)", "Stucco 6 ft block wall", "6 ft block, 6ft block, 6' block, block wall, 6 ft cmu, 6ft cmu, cmu", "lin ft", null, null, 40, 50],
  ["Block Column", "Stucco block columns", "column, columns, pillar, block column", "ea", null, null, 60, 80],
  ["Stack Stone Installation", "Stack stone", "stack stone, stacked stone, stone veneer", "sq ft", null, null, 6, 6],
  ["Stucco Application (separate payout)", "Stucco application", "stucco", "sq ft", null, null, 1, 2],
];
