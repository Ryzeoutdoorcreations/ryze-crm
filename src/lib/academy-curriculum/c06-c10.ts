/** COURSES 06–10: Outdoor Kitchens, Fire Features, Landscape Lighting, Irrigation, Plants (David's master curriculum, 2026-12-06). */
import type { SeedCourse, SeedLesson } from "../academy-seed-content";
import { DESIGN, L, M, type Check } from "./kit";

const SALES = ["sales_rep", "sales_manager", "office", "production_manager"];
type Mk = (title: string, body: string, check: Check, std?: string, more?: SeedLesson["steps"]) => SeedLesson;
const mk = (emoji: string): Mk => (title, body, check, std, more) => L(emoji, title, body, check, std, more);

// ───────────── 06. Outdoor Kitchens & BBQ Islands ─────────────
const k = mk("🍖");
const KITCHEN_STD = `| Specification | Ryze standard |
| --- | --- |
| Construction | Custom-built in-house |
| Framing | Welded 1" × 1" square metal tubing |
| Exterior finishes | Stucco or stack stone |
| Color selection | RyzeOS Design section |
| Utilities | Quoted separately |
| Warranty | 10 years |`;

export const kitchens: SeedCourse = {
  key: "pk06-kitchens", title: "06. Outdoor Kitchens & BBQ Islands", emoji: "🍖", audience: "everyone", status: "published",
  summary: "Custom-built in-house on welded 1\" × 1\" square metal tubing: finishes, layouts, utilities, the 10-year warranty and value.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Products, Construction & Recommendations", [
    k("In-House Construction", "Ryze builds its outdoor kitchens in-house using **welded 1\" × 1\" square metal tubing**.\n\nThis construction method allows kitchens to be customized according to the customer's available space, appliance selections, and intended layout.",
      ["What framing material does Ryze use for its outdoor kitchens?", "Welded 1\" × 1\" square metal tubing", "Wood studs", "Concrete block", "Prefabricated plastic panels", "Ryze kitchens are framed in-house with welded 1\" × 1\" square metal tubing."], "Our outdoor kitchens are custom-built in-house.", [{ title: "Approved standards", body: KITCHEN_STD }]),
    k("Exterior Finishes", "Ryze offers two outdoor kitchen exterior finishes:\n\n- Stucco.\n- Stack stone.\n\nAll approved colors and finishes are located in the Design section of RyzeOS.",
      ["Where should representatives find approved outdoor kitchen finishes?", "The RyzeOS Design section", "A paint store", "The appliance brochure", "Any finish the customer finds online", "Stucco and stack stone colors and finishes are in the RyzeOS Design section."], undefined, [DESIGN]),
    k("Custom Configurations", "Outdoor kitchens can be customized into appropriate straight, L-shaped, U-shaped, or other approved configurations.\n\nDesign around the customer's space, appliances, and entertainment needs.",
      ["What determines the outdoor kitchen configuration?", "Customer needs, available space and appliance selections", "Always a straight island", "The cheapest layout", "The crew's preference", "Design the layout around space, appliances and how they entertain."]),
    k("Appliances & Utilities", "Select appliances before finalizing kitchen construction.\n\nGas, electrical, and plumbing connections are quoted separately.",
      ["Are utility connections automatically included in outdoor kitchen construction?", "No, they're quoted separately", "Yes, all of them", "Only gas is included", "Only electrical is included", "Gas, electrical and plumbing connections are separate quote lines."]),
    k("Outdoor Kitchen Warranty", "Ryze provides a **10-year warranty** on its custom-built outdoor kitchens.",
      ["What warranty does Ryze provide on its outdoor kitchens?", "10 years", "2 years", "Lifetime", "20 years", "Ryze's custom-built kitchens carry a 10-year warranty."]),
    k("Outdoor Kitchen Value", "Explain the benefits of in-house construction, welded metal framing, customized designs, and approved exterior finishes.",
      ["What is a major advantage of in-house construction?", "Greater customization and control over construction quality", "Lower appliance prices", "No need for a foundation", "Utilities are included", "Building in-house means more customization and control over quality."]),
  ])],
};

// ───────────── 07. Fire Features ─────────────
const f = mk("🔥");
export const fire: SeedCourse = {
  key: "pk07-fire", title: "07. Fire Features", emoji: "🔥", audience: "everyone", status: "published",
  summary: "Custom fire features: finishes, design and placement, gas and electrical, warranty responsibilities and value.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Products, Construction & Recommendations", [
    f("Custom Fire Features", "Fire features create an outdoor focal point and a dedicated gathering area. Design the feature around the customer's available space and intended use.",
      ["What is a primary benefit of a fire feature?", "Creating a functional and inviting outdoor gathering area", "Cooling the yard in summer", "Replacing a pergola", "Improving drainage", "A fire feature is a focal point and a place to gather."]),
    f("Exterior Finishes", "Coordinate fire feature finishes with outdoor kitchens, pavers, decorative walls, and the home's exterior.\n\nUse approved colors and finishes available in the RyzeOS Design section.",
      ["Where should approved fire feature finishes be selected?", "The RyzeOS Design section", "Any home improvement store", "The burner manufacturer's catalog", "Whatever the crew has on hand", "Pick approved colors and finishes in the RyzeOS Design section, coordinated with the rest of the yard."], undefined, [DESIGN]),
    f("Design & Placement", "Consider seating, fire feature dimensions, surrounding hardscape, fuel supply, and required safety clearances.",
      ["What determines appropriate fire feature placement?", "Functionality, available space and applicable safety requirements", "Wherever it looks best, regardless of clearances", "As close to the house as possible", "Under a solid pergola roof", "Plan seating, size, hardscape, fuel and safety clearances."], "Maintain appropriate separation from combustible materials and structures."),
    f("Gas & Electrical Requirements", "Identify the customer's fuel requirements and confirm the selected burner system.\n\nRequired gas and electrical connections are quoted separately.",
      ["Are gas lines automatically included in standard fire feature construction?", "No, they're quoted separately", "Yes", "Only within 10 feet", "Only for propane", "Gas and electrical connections are separate quote lines."]),
    f("Warranty Responsibilities", "Representatives must communicate only the officially approved Ryze fire feature warranty and any applicable component warranty.",
      ["What determines fire feature warranty coverage?", "The approved warranty agreement", "Whatever the rep promises", "The same coverage as the structure for every component", "The burner's box", "Only communicate the officially approved warranty."], "Never assume that burner components have the same coverage as the custom-built structure."),
    f("Fire Feature Benefits", "Fire features create warmth, ambiance, and opportunities to enjoy outdoor living spaces during cooler months.",
      ["What is the main value of a fire feature?", "Enhanced outdoor comfort, ambiance and entertainment", "Lower energy bills", "Shade", "Weed prevention", "Warmth, ambiance and more time outside in cooler months."], "Recommend a design based on customer functionality, not simply the largest available option."),
  ])],
};

// ───────────── 08. Landscape Lighting ─────────────
const li = mk("💡");
export const lighting: SeedCourse = {
  key: "pk08-lighting", title: "08. Landscape Lighting", emoji: "💡", audience: "everyone", status: "published",
  summary: "Uplights and pathway lights, low-voltage systems, durable aluminum fixtures, designing lighting and the 2-year + 5-year warranties.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Products, Installation & Recommendations", [
    li("Landscape Lighting Benefits", "Landscape lighting enhances nighttime appearance, highlights landscape features, improves visibility, and extends the usability of outdoor living spaces.",
      ["What is a primary benefit of landscape lighting?", "Improved nighttime appearance and visibility", "Lower water use", "Weed prevention", "Cooler turf", "Lighting improves how the yard looks and how safely it's used at night."]),
    li("Uplights", "Uplights illuminate landscape and architectural features from below.\n\nCommon applications include trees, plants, decorative walls, and exterior home elevations.",
      ["What is the primary purpose of an uplight?", "To light landscape or architectural features from below", "To light a path from above", "To heat a patio", "To replace porch lights", "Uplights shine up onto trees, plants, walls and the home."], "Always use the term \"uplights,\" not \"spotlights.\""),
    li("Pathway Lights", "Pathway lights improve visibility and appearance along walkways, entrances, garden areas, and other outdoor spaces.",
      ["What is the primary purpose of pathway lighting?", "Improving nighttime walkway visibility", "Lighting the home's roofline", "Lighting trees from below", "Security floodlighting", "Pathway lights light walkways, entrances and garden areas."]),
    li("Low-Voltage Lighting Systems", "Low-voltage landscape lighting uses a transformer, wiring, and individual lighting fixtures.",
      ["What does a landscape lighting transformer do?", "Converts household power to the lower operating voltage", "Stores power in a battery", "Turns lights into uplights", "Waterproofs the wiring", "The transformer steps household power down to low voltage for the fixtures."]),
    li("Transformer & Wiring", "The transformer supplies power to the lighting system. Wiring distributes power to individual fixtures.\n\nRyze includes the necessary transformer and wiring in the applicable landscape lighting installation.",
      ["Are the standard transformer and wiring included?", "Yes", "No, both are extra", "Only the wiring", "Only the transformer", "The necessary transformer and wiring are included in the lighting installation."]),
    li("Fixture Construction", "Ryze landscape lighting fixtures are constructed from **durable aluminum**.\n\nThis provides a durable and professional outdoor lighting solution.",
      ["What material are Ryze lighting fixtures made from?", "Durable aluminum", "Plastic", "Wood", "Glass only", "Our fixtures are durable aluminum."]),
    li("Designing & Quoting Lighting", "Identify focal points, pathway locations, fixture quantities, transformer placement, and access to electrical power during the design process.",
      ["When should landscape lighting requirements be identified?", "During the initial landscape design", "After the install is complete", "Only if the customer asks later", "At the final walkthrough", "Plan focal points, paths, fixtures, transformer and power during design."]),
    li("Landscape Lighting Recommendations", "Explain how lighting transforms the nighttime appearance and functionality of a completed backyard.\n\nRecommend lighting where it provides meaningful visual and functional benefits.",
      ["What should determine recommended fixture locations?", "The desired nighttime appearance and functional lighting needs", "As many fixtures as possible", "Only where outlets exist", "One fixture per tree, always", "Put lights where they add real visual and functional value."]),
    li("Landscape Lighting Warranty", "Landscape lighting includes two separate warranties:\n\n- **2-year manufacturer warranty.**\n- **5-year Ryze warranty.**",
      ["What warranty protection comes with Ryze landscape lighting?", "A 2-year manufacturer warranty and a 5-year Ryze warranty", "Lifetime workmanship and labor", "10-year Ryze warranty only", "20-year labor and material", "Two warranties: 2-year manufacturer and 5-year Ryze."]),
  ])],
};

// ───────────── 09. Irrigation ─────────────
const ir = mk("💧");
export const irrigation: SeedCourse = {
  key: "pk09-irrigation", title: "09. Irrigation", emoji: "💧", audience: "everyone", status: "published",
  summary: "Drip irrigation, components, valves and zones, Hunter timers, planning, customer responsibilities and the 2-year warranty.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Products, Installation & Recommendations", [
    ir("Drip Irrigation", "Drip irrigation delivers water directly to the root zones of plants and trees, helping reduce unnecessary water consumption and evaporation.",
      ["What is the primary purpose of drip irrigation?", "Delivering water directly to plant root zones", "Watering artificial turf", "Spraying the whole yard evenly", "Cooling pavers", "Drip sends water straight to the roots and cuts waste."]),
    ir("Irrigation Components", "Representatives must understand the basic function of irrigation timers, valves, distribution lines, tubing, emitters, pressure regulators, and filters.",
      ["Which component regulates water delivery to an individual plant?", "The drip emitter", "The timer", "The valve", "The filter", "Emitters control the water each plant gets."]),
    ir("Valves & Zones", "Irrigation valves control water flow to designated zones.\n\nSeparate zones allow plants with different watering requirements to operate on independent schedules.",
      ["Why might different plants need separate irrigation zones?", "They may have different watering requirements", "To use more water", "Because each plant needs its own timer brand", "Zones are only for turf", "Zones let plants with different needs run on their own schedules."]),
    ir("Hunter Irrigation Timers", "Ryze offers **Hunter** irrigation timers.\n\nTimers allow homeowners to control watering schedules, durations, and individual irrigation zones.",
      ["Which irrigation timer brand does Ryze offer?", "Hunter", "Duralum", "Belgard", "PolySweep", "Ryze offers Hunter timers."]),
    ir("Existing vs. New Irrigation", "Evaluate existing irrigation systems, timer condition, available zones, valve locations, and water supply before recommending an extension or replacement.",
      ["What should happen before extending existing irrigation?", "Evaluate the existing system and its capacity", "Assume it works and extend it", "Replace it every time", "Nothing", "Check the timer, zones, valves and water supply first."], "Never assume existing irrigation is functional."),
    ir("Irrigation Installation Planning", "Plan irrigation requirements before installing artificial turf, pavers, gravel, and other finished landscape materials.\n\nStandard trenching and backfilling are included in the applicable irrigation installation. New valves and new timers are quoted separately.",
      ["When should irrigation requirements be identified?", "Before finished landscape materials are installed", "After the turf is down", "After the pavers are sealed", "At the final walkthrough", "Plan irrigation before turf, pavers and gravel go in."]),
    ir("Irrigation With New Plants", "Always discuss watering and irrigation requirements when new plants or trees are included in a project.",
      ["Why recommend irrigation with new plants?", "To support plant health and simplify watering", "Because plants are guaranteed with irrigation", "To use more water", "It isn't needed", "Irrigation keeps new plants healthy and makes watering easier."]),
    ir("Maintenance & Expectations", "Customers remain responsible for adjusting watering schedules, monitoring plant health, checking emitters, and addressing ongoing irrigation maintenance.\n\nAn automated system does not guarantee plant survival.",
      ["Does automated irrigation eliminate customer maintenance responsibilities?", "No", "Yes", "Yes, with a Hunter timer", "Yes, for 2 years", "Customers still adjust schedules, watch plants and check emitters."]),
    ir("Irrigation Warranty", "Ryze provides a **2-year warranty** on irrigation installations.",
      ["What warranty does Ryze provide on irrigation installations?", "2 years", "5 years", "10 years", "Lifetime", "Irrigation installations carry a 2-year Ryze warranty."]),
  ])],
};

// ───────────── 10. Plants & Landscaping ─────────────
const pl = mk("🌵");
export const plants: SeedCourse = {
  key: "pk10-plants", title: "10. Plants & Landscaping", emoji: "🌵", audience: "everyone", status: "published",
  summary: "Choosing plants and trees for Arizona from the RyzeOS Design section, container sizes, mature size, irrigation and expectations.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Products, Design & Recommendations", [
    pl("Landscaping Benefits", "Plants and trees bring color, texture, dimension, privacy, and natural beauty to outdoor living spaces.\n\nThey complement artificial turf, pavers, decorative gravel, walls, and other hardscape features.",
      ["What is a primary benefit of adding plants to a landscape design?", "Natural beauty, color and dimension", "Eliminating all maintenance", "Replacing irrigation", "Structural support", "Plants add color, texture, dimension, privacy and beauty."]),
    pl("Plant Selection in RyzeOS", "Use the Design section of RyzeOS to present approved plants and trees.\n\nRecommend plants based on available space, customer preferences, and intended landscape appearance.",
      ["Where should representatives access approved plant selections?", "The RyzeOS Design section", "Any nursery website", "The customer's neighbor's yard", "Social media", "Present approved plants and trees from the RyzeOS Design section."], undefined, [DESIGN]),
    pl("Plant Container Sizes", "Plants are commonly sold according to nursery container size.\n\nA container size describes the nursery container, not the exact height or mature dimensions of the plant.\n\nUse the approved RyzeOS catalog for available container sizes.",
      ["What does a 15-gallon plant refer to?", "Its nursery container size", "Its exact height", "Its mature size", "How much water it needs a day", "Container size is the pot, not the plant's height or mature size."]),
    pl("Selecting Plants for Arizona", "Consider sunlight exposure, heat tolerance, watering requirements, mature size, and ongoing maintenance.\n\nRecommend plants suitable for their intended location.",
      ["What should determine whether a plant suits a location?", "Sunlight, climate, watering needs and mature size", "Only its color", "Only its price", "Only its container size", "Match the plant to sun, heat, water and space."]),
    pl("Mature Plant Size", "Plants continue growing after installation.\n\nConsider mature dimensions to prevent overcrowding and future conflicts with pathways, walls, pergolas, and other structures.",
      ["Why must representatives understand mature plant size?", "To prevent overcrowding and future design conflicts", "Because plants never grow after planting", "To pick the container size", "It doesn't matter", "Plan for full-grown size so plants don't crowd paths and structures."]),
    pl("Plants & Irrigation", "Always discuss appropriate irrigation when quoting new plants or trees.\n\nDetermine whether the existing irrigation system is sufficient.",
      ["What additional service should always be discussed when selling plants?", "Irrigation", "Paver sealing", "Insulated roofing", "Structural retaining walls", "Always talk irrigation with new plants and check the existing system."]),
    pl("Customer Expectations", "Plants are living products. Their appearance, growth rate, flowering, and health can vary depending on environmental conditions and maintenance.",
      ["Why may delivered plants look different from their catalog images?", "Natural variation in living plants", "The wrong plant was delivered", "Catalog images are always exact", "They were installed wrong", "Living plants vary. Never promise they'll match the photos."], "Never guarantee that delivered plants will look identical to product photographs."),
    pl("Complete Landscaping Design", "Incorporate plants, trees, gravel, irrigation, and landscape lighting into a cohesive outdoor living design.\n\nEvery product should serve a purpose and complement the surrounding materials.",
      ["What is the objective of a complete landscaping design?", "A cohesive outdoor living space", "Using as many products as possible", "The lowest possible price", "Only adding plants", "Every product should have a purpose and fit the whole design."]),
  ])],
};
