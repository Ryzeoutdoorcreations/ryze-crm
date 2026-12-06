/** COURSES 03–05: Decorative Gravel, Decorative Landscape Walls, Pergolas (David's master curriculum, 2026-12-06). */
import type { SeedCourse, SeedLesson } from "../academy-seed-content";
import { DESIGN, L, M, type Check } from "./kit";

const SALES = ["sales_rep", "sales_manager", "office", "production_manager"];

// ───────────── 03. Decorative Gravel ─────────────
const g = (title: string, body: string, check: Check, std?: string) => L("🪨", title, body, check, std);

export const gravel: SeedCourse = {
  key: "pk03-gravel", title: "03. Decorative Gravel", emoji: "🪨", audience: "everyone", status: "published",
  summary: "Why gravel belongs in the design, picking colors, natural variation, refreshes and setting expectations.",
  assign: { roles: SALES, dueDays: 30 },
  modules: [M("Selling Decorative Gravel", [
    g("Decorative Gravel Benefits", "Decorative gravel provides attractive, economical, low-maintenance ground coverage and complements turf, pavers, plants, and other landscaping features.",
      ["Why incorporate gravel into a landscape design?", "To create attractive and functional ground coverage", "To replace the base under pavers", "To make the yard weed-proof", "To hold turf infill", "Gravel is attractive, economical, low-maintenance ground cover that complements the rest of the design."]),
    g("Selecting Gravel Colors", "Select gravel colors that complement the home's exterior, pavers, artificial turf, and overall landscape design.",
      ["What should determine gravel color selection?", "Surrounding materials and customer preferences", "Whatever is cheapest", "Always the same color on every job", "The color of the turf infill", "Pick colors that work with the home, pavers, turf and the overall design."]),
    g("Natural Color Variations", "Decorative gravel is a natural material. Color and appearance can vary between quarries, deliveries, and existing weathered material.",
      ["Why might new gravel look different from existing gravel?", "Natural material variation and weathering", "It was installed wrong", "It's a different product every time", "It hasn't been sealed", "Gravel is natural and varies by quarry, delivery and weathering."], "Never guarantee exact gravel color matches."),
    g("Gravel Refreshes", "Recommend refreshing existing gravel when it helps create a consistent, clean, finished appearance during a landscape renovation.",
      ["Why recommend a gravel refresh?", "To create a cohesive finished appearance", "To remove all weeds permanently", "Because gravel expires", "To lower the price", "A refresh gives a consistent, clean finished look during a renovation."]),
    g("Weed Prevention", "Gravel can help reduce weed growth but does not eliminate weeds permanently.",
      ["Is decorative gravel weed-proof?", "No", "Yes", "Yes, for 10 years", "Yes, when it's refreshed", "Gravel helps reduce weeds but doesn't stop them for good."]),
    g("Complete Landscape Design", "Use gravel to complement turf, pavers, plants, planter areas, and outdoor living spaces.",
      ["How should decorative gravel be positioned?", "As a functional and decorative part of the complete landscape", "As a cheap filler only", "As a replacement for turf in every yard", "It shouldn't be offered", "Gravel works with turf, pavers, plants and planters as part of the whole design."]),
  ])],
};

// ───────────── 04. Decorative Landscape Walls ─────────────
const w = (title: string, body: string, check: Check, std?: string, more?: SeedLesson["steps"]) => L("🧱", title, body, check, std, more);

const WALLS = `| Product | Manufacturer | Height | Length | Depth | Finish |
| --- | --- | --- | --- | --- | --- |
| Weston | Belgard | 4" | 12" | 8" | Textured |
| Easton | Belgard | 4" | 12" | 8" | Smooth |
| Melville | Belgard | 4" | 20" | 10" | Smooth |`;

const WALL_STD = `| Component | Ryze standard |
| --- | --- |
| Concrete foundation depth | 5 inches |
| Foundation alternatives | Concrete or suitable installed paver patio |
| Block securing | Specialized wall block adhesive |
| Standard matching finish | Included |
| Maximum finished height | 4 feet |
| Structural retaining walls | Not offered |
| Warranty | Lifetime workmanship and labor |`;

const wallRow = (row: string) => ({ title: "Specifications", body: `| Manufacturer | Height | Length | Depth | Finish |\n| --- | --- | --- | --- | --- |\n${row}` });

export const walls: SeedCourse = {
  key: "pk04-walls", title: "04. Decorative Landscape Walls", emoji: "🧱", audience: "everyone", status: "published",
  summary: "Belgard Weston, Easton and Melville, the 4-foot limit, how Ryze builds decorative walls, and how to measure and recommend them. Decorative walls only.",
  assign: { roles: [...SALES, "installer"], dueDays: 30 },
  modules: [
    M("Decorative Wall Fundamentals", [
      w("Decorative Landscape Walls", "Decorative walls create raised planter areas, landscaping separation, dimension, and visual appeal.",
        ["What type of landscape walls does Ryze install?", "Decorative walls only", "Structural retaining walls", "Both decorative and structural walls", "Block walls over 6 feet", "Ryze installs decorative landscape walls only. Structural retaining walls are not offered."], "Ryze installs decorative landscape walls only. Structural retaining walls are not offered."),
      w("Understanding Wall Courses", "A course is one horizontal row of wall blocks.",
        ["What does one course mean?", "One horizontal row of blocks", "One vertical column of blocks", "One linear foot of wall", "The wall cap", "A course is one horizontal row of wall blocks."]),
      w("Wall Caps", "The standard wall cap or matching finishing component creates a clean finished appearance along the top of the wall.",
        ["What is the purpose of the wall cap?", "To provide a finished appearance", "To hold back soil", "To replace the foundation", "To add structural strength for retaining", "The cap or matching finish gives the top of the wall a clean finished look."]),
    ], "What decorative walls are, courses and caps."),
    M("Ryze Decorative Wall Collection", [
      w("Melville", "Premium, modern, large-format wall product with a smooth finish.",
        ["Which wall product is Ryze's large-format premium option?", "Melville", "Weston", "Easton", "Dimensions 12", "Melville is the premium, modern, large-format block (4\" × 20\" × 10\")."], undefined, [wallRow('| Belgard | 4" | 20" | 10" | Smooth |')]),
      w("Weston", "Traditional decorative wall product with a textured stone appearance.",
        ["Which wall product has a textured finish?", "Weston", "Easton", "Melville", "All three", "Weston is textured; Easton and Melville are smooth."], undefined, [wallRow('| Belgard | 4" | 12" | 8" | Textured |')]),
      w("Easton", "Smooth-faced decorative wall product with a clean, contemporary appearance.",
        ["Which is the smooth, traditional-size wall product?", "Easton", "Weston", "Melville", "Townscape", "Easton is smooth-faced in the traditional 4\" × 12\" × 8\" size."], undefined, [wallRow('| Belgard | 4" | 12" | 8" | Smooth |')]),
      w("Comparing Products", `Weston and Easton provide traditional-size wall blocks with different surface finishes. Melville provides a larger-format premium appearance.\n\n${WALLS}`,
        ["How do Weston and Easton differ?", "Same traditional size, different surface finish", "Different manufacturers", "Weston is large-format", "Easton is for structural walls", "Both are 4\" × 12\" × 8\" Belgard blocks; Weston is textured and Easton smooth."]),
      w("Maximum Wall Height", "Ryze's maximum finished decorative wall height is **four feet**, including the finished top.",
        ["What is Ryze's maximum finished decorative wall height?", "4 feet, including the finished top", "3 feet", "6 feet", "8 feet", "Four feet including the top. That limit never authorizes structural retaining walls."], "The four-foot limit does not authorize structural retaining wall installations."),
      w("Product Presentation", "Present Weston or Easton first. Introduce Melville as a premium upgrade.",
        ["Which wall products should be presented first?", "Weston or Easton", "Melville", "Whichever is most expensive", "None, let the customer choose", "Weston or Easton first; Melville as the premium upgrade."]),
      w("Standard Wall Caps & Upgrades", "The matching finish of the selected wall product is included.\n\nCustomers requesting a different decorative wall cap must be charged an additional amount.",
        ["What happens if a customer wants a different decorative wall cap?", "There is an additional charge", "It's included at no charge", "It can't be done", "The warranty is voided", "The matching finish is included; an alternative cap costs extra."]),
    ], "Weston, Easton and Melville."),
    M("Decorative Wall Installation", [
      w("Installation Process", `Establish the layout, prepare the approved foundation, level the first course, install and bond additional courses, and complete the matching top finish.\n\n${WALL_STD}`,
        ["What comes right after establishing the wall layout?", "Preparing the approved foundation", "Installing the cap", "Bonding the upper courses", "Backfilling soil", "Layout, foundation, level first course, bond additional courses, then the matching top finish."]),
      w("Foundation Preparation", "Install decorative walls on a **five-inch concrete foundation** or a suitable professionally installed paver patio.",
        ["What foundation does Ryze use for decorative walls?", "A 5-inch concrete foundation or a suitable installed paver patio", "Native soil", "2 inches of gravel", "A 1-inch sand bed", "Five inches of concrete, or a suitable professionally installed paver patio. Never native soil."], "Do not install decorative walls directly on native soil."),
      w("Installing the First Course", "Properly level and align the first course before installing additional blocks.",
        ["Why must the first course be level and aligned?", "Every course above it depends on it", "It's hidden, so it doesn't matter", "Only the cap needs to be level", "To save adhesive", "Level and align the first course before adding blocks."]),
      w("Staggering Joints", "Stagger wall block joints according to the selected wall system's approved installation requirements.",
        ["How are wall block joints laid out?", "Staggered per the wall system's approved requirements", "Lined up in straight vertical columns", "Randomly", "With 1-inch gaps", "Stagger joints the way the wall system calls for."]),
      w("Securing Wall Blocks", "Ryze bonds decorative wall blocks together using a **specialized wall block adhesive**.",
        ["How does Ryze secure decorative wall blocks?", "Specialized wall block adhesive", "Dry-stacked with no adhesive", "Mortar and rebar", "Landscape staples", "Blocks are bonded with specialized adhesive. No dry-stacking."], "Do not dry-stack walls without the approved adhesive."),
      w("Installing Wall Caps", "Install and secure the matching finishing component. Alternative cap selections require additional charges.",
        ["Are alternative wall cap selections included?", "No, they require an additional charge", "Yes, always", "Only on Melville", "Only on curved walls", "The matching finish is included; alternatives cost extra."]),
      w("Straight & Curved Walls", "Confirm product compatibility with the desired wall shape and account for necessary cutting.",
        ["What should be confirmed for a curved wall?", "Product compatibility with the shape and the cutting needed", "Nothing, every block curves the same", "That it's under 2 feet tall", "That it's a retaining wall", "Check the product works for the shape and plan for cuts."]),
      w("Raised Planter Areas", "Account for planter dimensions, soil, plants, irrigation, and water management. Additional landscaping services are separate from wall construction unless specifically included.",
        ["Are plants and irrigation for a raised planter included in wall construction?", "No, they're separate unless specifically included", "Yes, always", "Only the soil is excluded", "Only on Melville walls", "Landscaping services are separate from the wall unless the quote includes them."]),
      w("Installation Limitations", "Maximum decorative wall height is four feet.",
        ["Can Ryze build a 3-foot structural retaining wall?", "No, structural retaining walls aren't offered at any height", "Yes, under 4 feet", "Yes, with extra adhesive", "Yes, on a paver patio", "Structural retaining walls are not offered regardless of height."], "Structural retaining walls are not offered regardless of height."),
    ], "How Ryze builds a decorative wall."),
    M("Selling & Estimating Decorative Walls", [
      w("Decorative Wall Benefits", "Add dimension, visual appeal, and functional planter areas.",
        ["What benefits do decorative walls add?", "Dimension, visual appeal and functional planter areas", "Structural soil retention", "Flood protection", "Privacy screening over 6 feet", "Decorative walls add dimension, looks and planter space."]),
      w("Product Recommendations", "Weston or Easton first; Melville as a premium upgrade.",
        ["How should Melville be positioned?", "As a premium upgrade after Weston or Easton", "As the first option", "As the budget option", "It isn't offered", "Lead with Weston or Easton; Melville is the premium upgrade."]),
      w("Measuring Decorative Walls", "Measure wall length and determine the number of courses. A 40-foot wall with four courses represents **160 linear feet** of wall courses. Account for finished height.",
        ["A 40-foot wall with four courses equals how many linear feet of wall courses?", "160", "40", "44", "120", "Length × courses: 40 × 4 = 160 linear feet."]),
      w("Installation Value", "Explain the five-inch concrete foundation or suitable paver foundation and specialized adhesive.",
        ["Which installation details show decorative wall value?", "The 5-inch concrete (or suitable paver) foundation and specialized adhesive", "Dry-stacking", "Installing on native soil", "Plastic edging", "A real foundation and bonded blocks are the value."]),
      w("Alternative Wall Caps", "The standard matching finish is included. Alternative caps require additional charges.",
        ["Is the standard matching finish included?", "Yes; alternative caps cost extra", "No, every cap is extra", "Only on Weston", "Only on walls under 2 feet", "Matching finish included; alternatives are additional."]),
      w("Raised Planter Areas", "Consider plants, soil, irrigation, gravel, and lighting as appropriate separate selections.",
        ["How should plants, irrigation and lighting for a planter be handled?", "As appropriate separate selections", "Automatically included with the wall", "Never offered", "Only lighting is separate", "Treat them as their own selections on the quote."]),
      w("Installation Limitations", "Maximum four feet. Decorative applications only.",
        ["What are the limits on Ryze walls?", "4 feet maximum, decorative applications only", "6 feet maximum, any use", "No height limit", "Retaining walls only", "Up to four feet, decorative only."]),
      w("Lifetime Warranty", "Communicate the lifetime workmanship and labor warranty without promising lifetime material coverage.",
        ["What warranty do Ryze decorative walls carry?", "Lifetime workmanship and labor", "Lifetime material", "10-year workmanship", "2 years", "Lifetime workmanship and labor. Don't promise lifetime material coverage."]),
    ], "Measuring and recommending walls."),
  ],
};

// ───────────── 05. Pergolas ─────────────
const pg = (title: string, body: string, check: Check, std?: string, more?: SeedLesson["steps"]) => L("⛱️", title, body, check, std, more);

const PERGOLA_STD = `| Component | Standard |
| --- | --- |
| Manufacturer | Duralum |
| Standard posts | Included |
| Standard home attachment | Included |
| Electrical work | Quoted separately |
| Workmanship warranty | 10 years |
| Manufacturer warranty | Limited lifetime |`;

export const pergolas: SeedCourse = {
  key: "pk05-pergolas", title: "05. Pergolas", emoji: "⛱️", audience: "everyone", status: "published",
  summary: "Duralum aluminum pergolas: solid and lattice, attached and freestanding, installation and permitting, accessories, warranty and recommendations.",
  assign: { roles: [...SALES, "pergola_installer"], dueDays: 30 },
  modules: [
    M("Pergola Fundamentals", [
      pg("What Is a Pergola?", "A pergola provides overhead shade and creates a more functional outdoor living area.",
        ["What does a pergola provide?", "Overhead shade and a more functional outdoor living area", "A fully enclosed room", "Air conditioning", "A structural retaining wall", "A pergola shades the space and makes it more usable."]),
      pg("Solid vs. Lattice Pergolas", "Solid roofs provide continuous overhead shade and rain protection. Lattice roofs provide partial shade and allow sunlight and rain to pass through.",
        ["Which roof gives full overhead shade?", "Solid roof", "Lattice roof", "Both equally", "Neither", "Solid = continuous shade and rain protection; lattice = partial shade."]),
      pg("Duralum Aluminum Products", "Duralum aluminum products provide the appearance of wood without the same routine painting, staining, rot, and termite concerns associated with natural wood.",
        ["Who is Ryze's exclusive pergola manufacturer?", "Duralum", "Belgard", "Hunter", "Phoenix Paver", "Ryze exclusively offers Duralum aluminum pergolas."], "Ryze exclusively offers Duralum aluminum products. Ryze does not offer natural wood pergolas."),
      pg("Attached vs. Freestanding", "Attached pergolas connect to the home. Freestanding pergolas are independently supported.",
        ["What is a freestanding pergola?", "One that is independently supported", "One attached to the home", "One with no roof", "One made of wood", "Attached connects to the home; freestanding supports itself."]),
      pg("Pergola Components", "Understand the function of posts, beams, rafters, roof panels, footings, and attachment systems.",
        ["Can representatives independently determine structural specifications?", "No", "Yes", "Yes, for small pergolas", "Yes, if the customer agrees", "Know what each component does, but never set structural specs yourself."], "Representatives must not independently determine structural specifications."),
      pg("Arizona Heat", "Pergolas reduce direct sun exposure but do not eliminate surrounding outdoor air temperatures.",
        ["Can representatives promise a specific temperature reduction under a pergola?", "No", "Yes, 20 degrees", "Yes, with a solid roof", "Yes, with insulated roofing", "Pergolas cut direct sun but not the air temperature around them."], "Never guarantee a specific temperature reduction."),
      pg("Lifestyle Design", "Recommend the pergola based on intended use, shade requirements, seating, outdoor kitchens, and entertainment needs.",
        ["What should the pergola recommendation be based on?", "Intended use, shade, seating, outdoor kitchens and entertaining", "The largest size possible", "The cheapest option", "The roof color", "Design the pergola around how they'll use it."]),
      pg("Insulated Roof Systems", "While insulation can reduce heat transfer through roof panels, it does not eliminate the ambient heat surrounding an open-air outdoor living space.\n\nRecommend standard non-insulated solid roofing for customers seeking full overhead shade and practical value.",
        ["Does Ryze recommend insulated pergola roofs as a standard upgrade?", "No", "Yes, always", "Yes, for solid roofs", "Yes, for attached pergolas", "Insulation doesn't remove ambient heat in an open-air space. Recommend standard solid roofing."], "Ryze does not recommend insulated pergola roof systems as a standard upgrade."),
      pg("Pergola Warranty", "Ryze provides a **10-year workmanship warranty**.\n\nDuralum provides a **limited lifetime manufacturer warranty**.",
        ["What warranties come with a Ryze pergola?", "10-year Ryze workmanship and Duralum limited lifetime manufacturer", "Lifetime Ryze workmanship", "20-year labor and material", "2-year manufacturer only", "Ryze: 10-year workmanship. Duralum: limited lifetime manufacturer."], "Do not invent manufacturer warranty specifics."),
    ], "Duralum aluminum, roofs, structure types and warranty."),
    M("Duralum Products & Configurations", [
      pg("Solid Roof Pergolas", "Recommend for covered patios, outdoor kitchens, and entertainment areas requiring continuous overhead shade.",
        ["When should a solid roof pergola be recommended?", "When continuous overhead shade is needed", "When the customer wants sunlight through the roof", "Never", "Only for freestanding pergolas", "Solid roofs fit covered patios, kitchens and entertaining areas."]),
      pg("Lattice Roof Pergolas", "Recommend when customers want partial shade and natural sunlight.",
        ["When should a lattice roof be recommended?", "When the customer wants partial shade and natural sunlight", "When they want rain protection", "When they want full shade", "Never", "Lattice lets some sun and rain through."]),
      pg("Combination Roof Designs", "Combination designs incorporate solid and lattice sections.",
        ["Which combination designs can be quoted?", "Only configurations in the approved product catalog", "Any design the customer draws", "None", "Only lattice-over-solid", "Explain the concept, but only quote catalog configurations."], "Only quote configurations available within the approved product catalog."),
      pg("Attached Pergolas", "Evaluate attachment locations, existing structures, rooflines, and clearances.",
        ["What should be evaluated for an attached pergola?", "Attachment locations, existing structures, rooflines and clearances", "Only the color", "Nothing, every home is the same", "Only the post count", "Check where and how it will attach to the home."]),
      pg("Freestanding Pergolas", "Independently supported structures suitable for detached entertainment areas.",
        ["Where do freestanding pergolas fit well?", "Detached entertainment areas", "Only against the house", "Inside the home", "Only over pools", "Freestanding pergolas suit areas away from the house."]),
      pg("Color Selections", "Use approved Duralum color options within the current RyzeOS Design catalog.",
        ["Where do representatives find approved pergola colors?", "The current RyzeOS Design catalog", "Any paint store", "An old printed brochure", "Whatever the customer wants", "Use the approved Duralum colors in the Design catalog."], undefined, [DESIGN]),
      pg("Height & Dimensions", "Account for width, projection, finished height, post placement, and existing property limitations.",
        ["What should be accounted for when sizing a pergola?", "Width, projection, finished height, post placement and property limits", "Only width", "Only the roof type", "Nothing", "Size it with every dimension and site limit in mind."]),
      pg("Selecting Configurations", "Recommend the roof and structure configuration based on the customer's intended use.",
        ["What determines the recommended pergola configuration?", "The customer's intended use", "The largest available size", "Always attached and solid", "Always freestanding and lattice", "Match roof and structure to how they'll use it."]),
    ], "Roofs, structures, colors and sizing."),
    M("Pergola Installation & Permitting", [
      pg("Installation Process", `Confirm layout, attachment points, post locations, structural requirements, applicable approvals, foundations, roof system, and accessories before completing installation.\n\n${PERGOLA_STD}`,
        ["What should be confirmed before completing a pergola installation?", "Layout, attachments, posts, structure, approvals, foundations, roof and accessories", "Only the color", "Only the price", "Nothing", "Confirm every part of the plan before the install."]),
      pg("Post Foundations", "Pergola posts require foundations appropriate for the structure, approved engineering requirements, and site conditions.",
        ["Can existing concrete or pavers be assumed to support pergola posts?", "No", "Yes, always", "Yes, if it's a lattice roof", "Yes, if the posts are aluminum", "Post foundations must match the structure, engineering and site."], "Do not assume existing concrete or pavers independently provide adequate structural support."),
      pg("Home Attachment", "Evaluate existing attachment locations, rooflines, fascia, stucco, windows, doors, gutters, and available height.",
        ["What should be evaluated for home attachment?", "Attachment locations, rooflines, fascia, stucco, windows, doors, gutters and height", "Only the paint color", "Only the patio size", "Nothing", "Look at everything the pergola will connect to or clear."]),
      pg("Post Placement & Structural Spans", "Spans and post placement follow installation and engineering requirements.",
        ["Can a representative remove a support post to open up a view?", "No, not without installation or engineering approval", "Yes, if the customer asks", "Yes, on lattice roofs", "Yes, if it's under 20 feet", "Never promise unsupported spans or drop posts without approval."], "Never promise unsupported spans or eliminate necessary support posts without installation or engineering approval."),
      pg("Solid Roof Drainage", "Consider where rainwater will discharge and how drainage may affect surrounding structures and landscaping.",
        ["What should be considered with solid roof drainage?", "Where rainwater discharges and how it affects structures and landscaping", "Nothing, rain isn't an issue", "Only the roof color", "Only lattice roofs drain", "Plan where the water from a solid roof will go."]),
      pg("Permitting", "Municipal permitting requirements may vary.",
        ["Can a representative tell a customer a permit isn't needed before confirming?", "No", "Yes", "Yes, for freestanding pergolas", "Yes, for small pergolas", "Requirements vary by city; confirm before saying a permit isn't needed."], "Confirm project-specific requirements before telling a customer a permit is unnecessary."),
      pg("Engineering", "Engineering may establish foundation requirements, attachment methods, and approved structural spans.",
        ["Who may approve structural changes to a pergola?", "Not the representative; engineering and installation approval are required", "The representative", "The customer", "The HOA", "Representatives must not approve structural changes on their own."], "Representatives must not independently approve structural changes."),
      pg("HOA Approval", "HOA approval and municipal permits are separate requirements. Identify applicable HOA restrictions before proceeding.",
        ["Are HOA approval and a municipal permit the same thing?", "No, they are separate requirements", "Yes", "The permit replaces HOA approval", "HOA approval replaces the permit", "Identify HOA restrictions as well as permits."]),
      pg("Electrical Requirements", "Electrical work is quoted separately from standard pergola installation and accessory charges.",
        ["How is electrical work for a pergola handled?", "Quoted separately", "Included with the pergola", "Included with any fan", "Not available", "Electrical work is a separate quote line."]),
      pg("Installation Timelines", "Material availability, engineering, permitting, HOA approval, and scheduling can affect project timelines.",
        ["Can a representative guarantee an installation date before confirming requirements?", "No", "Yes", "Yes, within 2 weeks", "Yes, if paid in full", "Materials, engineering, permits, HOA and scheduling all affect timing."], "Never guarantee installation dates before confirming the applicable requirements."),
    ], "Foundations, attachment, permits, engineering and HOA."),
    M("Pergola Accessories & Upgrades", [
      pg("Outdoor Ceiling Fans", "Ceiling fans improve air circulation and outdoor comfort. They do not lower the ambient outdoor air temperature.",
        ["What is the benefit of a pergola ceiling fan?", "Improved air circulation", "Lowering the outdoor air temperature", "Rain protection", "Structural support", "Fans move air for comfort; they don't lower air temperature."]),
      pg("Recessed Lighting", "Provides integrated overhead lighting for evening entertainment and outdoor dining.",
        ["What is the benefit of recessed lighting?", "Integrated evening lighting", "Heating the space", "Lowering temperatures", "Replacing landscape lighting everywhere", "Recessed lights give built-in overhead light for evenings."]),
      pg("Electrical Outlets", "Identify the customer's electrical outlet needs during the design process. Required electrical work is quoted separately.",
        ["When should outlet needs be identified?", "During the design process", "After the install", "Never", "Only if the customer complains", "Find out outlet needs during design; the electrical work is quoted separately."]),
      pg("Outdoor Television Preparation", "Consider mounting requirements, electrical access, viewing angles, and suitability of the structure.",
        ["Can representatives promise TV mounting that isn't in the approved estimate?", "No", "Yes", "Yes, on solid roofs", "Yes, if it's under 65 inches", "Don't promise mounting services that aren't in the estimate."], "Do not promise television mounting services that are not included in the approved estimate."),
      pg("Separate Electrical Work", "Purchasing fans or recessed lights does not automatically include running power, installing circuits, or other electrical services.",
        ["Does buying a fan include running power to it?", "No, electrical work is separate", "Yes", "Yes, within 50 feet", "Yes, on attached pergolas", "Fans and lights don't include power runs, circuits or other electrical work."]),
      pg("Functional Accessories", "Recommend accessories based on intended use, including ceiling fans and recessed lighting.",
        ["How should pergola accessories be selected?", "Based on how the customer will use the space", "Add every accessory to every job", "Never recommend accessories", "Based on the price only", "Recommend fans and lights where they fit the use."]),
      pg("Avoiding Unnecessary Upgrades", "Prioritize shade coverage, functional sizing, fans, and lighting rather than recommending insulated roofing as a standard upgrade.",
        ["Which should be prioritized over insulated roofing?", "Shade coverage, functional sizing, fans and lighting", "Thicker insulation", "Wood beams", "A second roof", "Spend the budget on what improves comfort and use."]),
    ], "Fans, lighting and what's quoted separately."),
    M("Selling & Estimating Pergolas", [
      pg("Outdoor Living Experience", "Explain how a pergola expands usable outdoor living space.",
        ["What should representatives explain about a pergola?", "How it expands usable outdoor living space", "That it cools the air", "That it's maintenance-free wood", "That it never needs permits", "Focus on more usable outdoor living."]),
      pg("Intended Use", "Identify shade, seating, dining, and entertainment requirements.",
        ["What should be identified before designing a pergola?", "Shade, seating, dining and entertainment needs", "Only the color", "Only the budget", "Only the HOA name", "Learn how they'll use the space."]),
      pg("Duralum Benefits", "Aluminum construction, woodgrain appearance, low maintenance, and applicable warranties.",
        ["Which is a Duralum benefit?", "Aluminum construction with a woodgrain appearance and low maintenance", "Natural cedar construction", "Insulated roofing included", "No permits ever needed", "Aluminum, woodgrain look, low maintenance and warranties."]),
      pg("Measuring Pergolas", "Multiply overall width by projection to calculate roof coverage. A 20' × 15' pergola is **300 square feet**.",
        ["How many square feet of roof coverage is a 20' × 15' pergola?", "300", "35", "150", "600", "Width × projection: 20 × 15 = 300 square feet."]),
      pg("Solid vs. Lattice", "Solid for full overhead shade; lattice for partial shade.",
        ["Which roof gives partial shade?", "Lattice", "Solid", "Insulated", "None", "Lattice = partial shade; solid = full shade."]),
      pg("Appropriate Sizing", "Recommend dimensions that accommodate the customer's intended use.",
        ["How should pergola size be chosen?", "To fit the customer's intended use", "As big as possible", "As small as possible", "Always 10' × 10'", "Size it for how the space will be used."]),
      pg("Accessories", "Include applicable fans, recessed lights, and separately quoted electrical work.",
        ["How is electrical work for pergola accessories quoted?", "Separately", "Included in the fan price", "Included in the pergola price", "Not quoted", "Fans and lights go on the quote, with electrical quoted separately."]),
      pg("Insulated Roofing", "Do not recommend unnecessary insulated roofing upgrades.",
        ["Should representatives recommend insulated roofing as an upgrade?", "No, not as an unnecessary upgrade", "Yes, on every pergola", "Yes, for attached pergolas", "Yes, for lattice roofs", "Insulated roofing isn't recommended as a standard upgrade."]),
      pg("Warranty", "10-year Ryze workmanship and limited lifetime manufacturer warranty.",
        ["What is the Ryze pergola workmanship warranty?", "10 years", "Lifetime", "20 years", "2 years", "10-year Ryze workmanship plus Duralum's limited lifetime manufacturer warranty."]),
      pg("Product Value", "Never compromise foundations, structural support, or installation quality to reduce costs.",
        ["Can foundations or structural support be reduced to lower the price?", "No, never", "Yes, if the customer asks", "Yes, on small pergolas", "Yes, on lattice roofs", "Never cut foundations, structure or install quality to save money."]),
      pg("Customer Expectations", "Communicate engineering, permitting, installation, and electrical limitations.",
        ["What limitations should pergola customers understand?", "Engineering, permitting, installation and electrical", "None", "Only the color choices", "Only the price", "Be upfront about engineering, permits, install and electrical."]),
      pg("Confirming Product Selections", "Confirm size, roof configuration, attachment type, color, and approved accessories.",
        ["What should be confirmed before finalizing a pergola?", "Size, roof, attachment type, color and approved accessories", "Only the price", "Only the install date", "Nothing", "Confirm every selection before finalizing."]),
    ], "Product-specific recommendations for pergolas (not the general sales process)."),
  ],
};
