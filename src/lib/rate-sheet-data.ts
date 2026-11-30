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
