/**
 * Ryze Academy starting content (2026-12-05). Loaded ONCE into the database by src/lib/academy-seed.ts; after that
 * Owner/Admin edit everything in the app and this file is not read again (new installs only).
 *
 * Sources, so nothing is made up: David's decisions saved while building RyzeOS (pricing, colors, warranty lengths,
 * deposit and commission rules, pergola/BBQ/wall rules), Ryze's own price book descriptions (from Jobber), the
 * vendor/purchase order rules, and how the app works. Where Ryze's own method, spec or policy isn't known, the text
 * says "TO CONFIRM:" and the lesson is "pending" (pending administrative approval).
 */
import type { AcademyStep, Audience, CourseStatus, Quiz } from "./academy";

export type SeedLesson = { title: string; emoji: string; summary: string; minutes?: number; approval: "approved" | "pending"; steps: AcademyStep[]; quiz?: Quiz; legacySlug?: string };
export type SeedModule = { title: string; summary?: string; lessons: SeedLesson[] };
export type SeedCourse = {
  key: string; title: string; summary: string; emoji: string; audience: Audience; status: CourseStatus;
  modules: SeedModule[]; exam?: Quiz; assign?: { roles: string[]; dueDays: number };
};
export type SeedCategory = { slug: string; name: string; emoji: string; description: string; color: string; courses: SeedCourse[] };

const C = "TO CONFIRM:";
const img = (src: string, caption?: string, wide = false) => ({ type: "image" as const, src, caption, wide });
const go = (url: string, caption: string) => ({ type: "link" as const, url, caption });
const q = (question: string, choices: string[], answer: number, explain?: string) => ({ q: question, choices, answer, explain });

const SALES = ["sales_rep", "sales_manager"];

// ───────────────────────── 1. Company Culture and Onboarding ─────────────────────────
const culture: SeedCourse[] = [{
  key: "welcome", title: "Welcome to Ryze Outdoor Creations", emoji: "👋", audience: "everyone", status: "published",
  summary: "Who we are, who does what, and your first days on the team.",
  assign: { roles: ["sales_rep", "sales_manager", "setter", "office", "production_manager", "events_manager", "event_staff", "marketing_manager"], dueDays: 7 },
  modules: [{
    title: "Who we are",
    lessons: [
      { title: "About Ryze", emoji: "🏜️", summary: "What we build, where, and how to reach the office.", approval: "pending", minutes: 3, steps: [
        { title: "What we do", body: "Ryze Outdoor Creations designs and installs outdoor living projects in Arizona: **artificial turf and putting greens, pavers and travertine, block and seat walls, aluminum pergolas, BBQ islands and fire pits**, plus gravel, demo, irrigation, drainage and outdoor lighting." },
        { title: "The office", body: "**190 E Corporate Pl, Suite 4, Chandler, AZ 85225**\n**(480) 431-6497**\nArizona ROC license **#343847**. This is printed on every quote and contract." },
        { title: "Our story, mission and values", body: `${C} Ryze's story, mission statement and core values. Add them here so every new teammate hears them the same way.` },
        { title: "What makes Ryze different", body: `${C} The reasons customers pick Ryze over other installers (for example warranty, in-house design, warehouse-built kitchens, speed). Only list what the company stands behind.` },
      ] },
      { title: "Who does what", emoji: "🧑‍🤝‍🧑", summary: "Every role at Ryze and what it handles.", approval: "approved", minutes: 3, steps: [
        { title: "Office and management", body: "- **Owner**: everything.\n- **Admin**: everything except deleting sensitive data.\n- **Office Staff**: everything except Settings; runs confirmations, payments and automations.\n- **Production Manager**: production, crews, purchase orders and job costs; finalizes commission and sub payouts.\n- **Marketing Manager**: marketing, leads and events reporting." },
        { title: "Sales", body: "- **Appointment Setters** book leads onto the calendar (the rep is left blank).\n- The office confirms the appointment and **reps are assigned the night before**.\n- **Sales Reps** run the appointment, design and quote, and sign the contract. Reps see customer prices, not Ryze's costs.\n- **Sales Managers** lead the reps." },
        { title: "Events and field", body: "- **Brand Ambassadors** work events and sign up customers with an appointment.\n- **Field Crew** (mostly subcontractors) see the customer's name, address and the work order only.\n- **Pergola Installers** see the pergola install board only, with no prices." },
      ], quiz: { questions: [
        q("Who books leads onto the calendar?", ["Sales Reps", "Appointment Setters", "Field Crew"], 1),
        q("When are sales reps assigned to appointments?", ["When the lead comes in", "The night before", "The morning of"], 1),
        q("What do Field Crew see?", ["Everything on the job, with prices", "Name, address and the work order", "Only photos"], 1),
      ] } },
    ],
  }, {
    title: "Getting started",
    lessons: [
      { title: "Your first days", emoji: "🗓️", summary: "Logins, paperwork, training and who to ask.", approval: "pending", minutes: 3, steps: [
        { title: "Your login", body: "An Owner or Admin adds you in RyzeOS and you get a **temporary password**. On the first sign-in you add your photo and a short bio (customers see them in the \"Meet your rep\" message)." },
        { title: "Paperwork", body: "New Sales Reps **e-sign their onboarding paperwork** in RyzeOS before the app opens (SSN or EIN)." },
        { title: "Training", body: "RyzeOS opens a **hands-on walkthrough** for your role the first time. Then work through your assigned courses here in Ryze Academy: they show on the Academy home under **Assigned to you**, with due dates." },
        { title: "Ride-alongs", body: "New reps can shadow another rep's appointment (the rep adds you as a shadow on the appointment)." },
        { title: "Your first week schedule", body: `${C} What a new hire's first week looks like at Ryze (ride-alongs, product training at the warehouse, first solo appointment), and who their go-to person is.` },
      ] },
      { title: "Company policies", emoji: "📋", summary: "Dress code, vehicles, time off and conduct.", approval: "pending", minutes: 2, steps: [
        { title: "Time off", body: "Request time off on the **Calendar** (+ › Time off). It blocks your open slots so no appointments are booked." },
        { title: "Dress code and appearance", body: `${C} Ryze's dress code for sales, office and field.` },
        { title: "Vehicles and job sites", body: `${C} Vehicle, signage and parking rules at customers' homes.` },
        { title: "Conduct and communication", body: `${C} How we talk to customers and each other, phone and text etiquette, response times.` },
      ] },
    ],
  }],
}];

// ───────────────────────── 2. Product Knowledge ─────────────────────────
const TURF_SAFE = "Ryze's price book says: products undergo testing for safety and non-toxicity, no detectable traces of PFAS chemicals or RCRA hazardous waste heavy metals; the grass is 100% lead-free, heat and frost resistant, UV stabilized and non-flammable.";
const products: SeedCourse[] = [
  {
    key: "turf", title: "Artificial Turf & Putting Greens", emoji: "🌱", audience: "everyone", status: "published",
    summary: "Our turf lineup, infills, putting greens, and the 20-year warranty.",
    assign: { roles: SALES, dueDays: 14 },
    modules: [{
      title: "Turf products",
      lessons: [
        { title: "Our turf lineup", emoji: "🌱", summary: "Every turf in the price book and what sets them apart.", approval: "approved", minutes: 4, steps: [
          { title: "The lineup (from the price book)", body: "- **Olive Blend**: 65 oz total weight, 1.26\" pile, 15 ft roll.\n- **Gold Blend**: 77 oz, 1.57\" pile, **12 ft roll**.\n- **Desert Blend**: 93 oz, 1.77\" pile, 15 ft roll.\n- **Jewel**: 103 oz, 1.77\" pile, 15 ft roll.\n- **Arete**: 120 oz, 2\" pile, 15 ft roll.\n- **Hydro-Flow**: 100 oz, 2\" pile, 20 oz SuperFlow backing, 15 ft roll.\n- **Eco 82** (87 oz, 1.75\") and **Eco 94 / Eco 96** (99 oz, 2\").\n\nEvery turf has a **20 year warranty**." },
          { title: "What the numbers mean", body: "**Total weight** (oz per sq yd) is how much material is in the turf: heavier usually feels fuller. **Pile height** is how tall the blades are. **Backing** holds the blades; most of ours use a 25 oz PP+PP+PU backing." },
          { title: "Safety", body: TURF_SAFE },
          { title: "Rolls run one way", body: "Turf blades lean one direction, so **every roll in a yard runs the same way**. Rolls are **15 ft wide** (Gold Blend 12 ft). The drawing tool lays out the rolls for you and shows the cut list on the work order." },
        ] },
        { title: "Infill options", emoji: "⏳", summary: "Silica, Cool Tech and Camofill: what each is for.", approval: "approved", minutes: 3, steps: [
          { title: "Silica sand", body: "Recommended for **front yards only**. Not recommended for backyards with children or pets (price book)." },
          { title: "Cool Tech sand", body: "Uses **evaporative cooling**: it holds moisture from irrigation, rain, dew or a garden hose and releases it as the sun heats the turf, cooling it **by up to 50°F** (price book)." },
          { title: "Camofill", body: "Designed for **pets** and safe for the whole family. Antimicrobial Zinc Omadine (ZOE) in the coating inhibits bacteria, fungi and algae; non-toxic, helps reduce pet urine odors, safe for playgrounds (price book)." },
          { title: "How much", body: "Infill is ordered at **1 bag per 25 sq ft of turf, rounded down**. The quote line says which infill, and the purchase order orders that kind." },
        ] },
        { title: "Putting greens", emoji: "⛳", summary: "Happy Putt and the cup and flag kit.", approval: "approved", minutes: 2, steps: [
          { title: "Happy Putt", body: "85 oz total weight, .71\" pile, 15 ft roll, infill 2.5 lbs per sq ft, 20 year warranty." },
          { title: "Cup and flag kit", body: "Flag, pole and cup. The customer picks the flag color: **Green, Blue, White, Black or Red**." },
          { title: "What the install includes", body: "Labor, base materials, plate compaction, nails, cutting turf edges, power broom finish, and installing the cup and flag (price book)." },
        ] },
        { title: "Which turf for which yard", emoji: "🧭", summary: "Matching the turf and infill to how the yard is used.", approval: "pending", minutes: 2, steps: [
          { title: "Ask how the yard is used", body: "Kids, dogs, sun exposure, front or back yard, and how they want it to look and feel. Then match the turf and infill." },
          { title: "Ryze's recommendations", body: `${C} Which turf Ryze recommends for dogs, for heavy play, for front yards and for budget jobs, and the best/better/good lineup reps should present.` },
          { title: "Infill rule of thumb", body: "From the price book: silica for front yards only; Camofill for pets; Cool Tech when heat is the worry." },
        ] },
        { title: "Turf warranty and care", emoji: "🛡️", summary: "20 years, what isn't covered, and the maintenance package.", approval: "approved", minutes: 2, steps: [
          { title: "Warranty", body: "Turf: **20 years**, labor and material, starting when the job is completed. **Never covered: weeds or grass growing through** any product." },
          { title: "Not covered = service fee", body: "A service call for something not covered is a **$100 assessment fee** plus labor and materials." },
          { title: "Maintenance package", body: "Debris removal, brushing, infill redistribution and spot cleaning, with Oxyturf cleaner to sanitize and deodorize (price book)." },
        ] },
      ],
    }],
    exam: { questions: [
      q("How wide are most of our turf rolls?", ["10 ft", "12 ft", "15 ft"], 2, "Gold Blend is the exception at 12 ft."),
      q("Which infill is recommended for front yards only?", ["Silica sand", "Camofill", "Cool Tech"], 0),
      q("Which infill is made for pets?", ["Silica sand", "Camofill", "Cool Tech"], 1),
      q("How long is the turf warranty?", ["5 years", "10 years", "20 years"], 2),
      q("Is grass growing through the turf covered?", ["Yes", "No"], 1),
      q("Why do all rolls in a yard run the same direction?", ["It's cheaper", "The blades lean one way", "It's faster to install"], 1),
    ] },
  },
  {
    key: "pavers", title: "Pavers, Travertine & Borders", emoji: "🧱", audience: "everyone", status: "published",
    summary: "Belgard and Phoenix pavers, travertine, borders, coping, and how they're measured.",
    assign: { roles: SALES, dueDays: 14 },
    modules: [{
      title: "Paver products",
      lessons: [
        { title: "Our paver lines", emoji: "🧱", summary: "Belgard, Phoenix Paver and travertine.", approval: "approved", minutes: 4, steps: [
          { title: "Belgard", body: "- **Dimensions 6**: 6x6, 6x9, 6x3. Sold per pallet (120 sq ft).\n- **Dimensions 12**: 6x12, 12x12, 12x18. Per pallet (120 sq ft).\n- **Dimensions 18 slab**: 9x18, 18x18, 18x27. Per pallet (120 sq ft).\n- **Catalina Grana**: 6x12, 9x12, 12x12.\n- **Travertino**: 3-piece combo 6x6, 6x12, 12x12 (Silverado and Echo Canyon only).\n- **24\"x24\" stepping stones**: 20 pieces per pallet, sold by the full pallet, set with gravel or turf joints.\n\nDimensions pavers carry a **lifetime manufacturer warranty** (price book)." },
          { title: "Phoenix Paver", body: "**Standard, Holland and Townscape** styles. The customer picks the color and style." },
          { title: "Premium travertine", body: "3-piece Roman pattern (6x6, 6x12, 12x12) with polymer sand in the joints. Prices vary by color: check with the vendor (price book). Larger formats add $1 per sq ft to the install." },
          { title: "Color varies", body: "From Ryze's terms: we **can't guarantee all pavers will be uniform in color**. Say so when the customer picks." },
        ] },
        { title: "Paver colors", emoji: "🎨", summary: "Colors by line, with swatches.", approval: "approved", minutes: 2, steps: [
          { title: "Belgard colors (price book)", body: "- Dimensions 6 / 12: Bella, Rio, Sierra, Sonoran Gray, Victorian.\n- Dimensions 18: Hickory, Scandia Gray, Sepia.\n- Catalina Grana: Bella, Rio, Sonoran Gray, Victorian, Cream Tan Brown, Scandia Gray, Hickory, Sepia.\n- Stepping stones: Sierra, Rio, Victorian." },
          { title: "Phoenix Paver colors in the drawing tool", body: "The 3D view shows these Phoenix Paver colors.", media: [img("/pavers/pavers-territorial.jpg", "Territorial"), img("/pavers/pavers-native.jpg", "Native"), img("/pavers/pavers-slate.jpg", "Slate"), img("/pavers/pavers-tierra-norte.jpg", "Tierra Norte"), img("/pavers/pavers-black.jpg", "Black"), img("/pavers/pavers-gray.jpg", "Gray")] },
        ] },
        { title: "Borders and pool coping", emoji: "🔲", summary: "Phoenix and Belgard borders, and coping.", approval: "approved", minutes: 2, steps: [
          { title: "Borders (installed price includes materials)", body: "- **Phoenix Paver border**: Territorial, Native, Charcoal, Tierra Norte, Slate.\n- **Belgard Dimensions 6x9 border**: Bella, Graphite, Midnight, Rio, Sierra, Sonoran Gray, Victorian." },
          { title: "Pool coping", body: "A finished edge around the pool that protects it from water damage; durable and slip-resistant. Priced with all coping and labor (price book)." },
        ] },
        { title: "How pavers are measured and ordered", emoji: "📐", summary: "Installed sq ft, whole pallets, and base.", approval: "approved", minutes: 2, steps: [
          { title: "Two numbers on one line", body: "On a drawing quote, **labor is charged on the installed sq ft** and the **paver product on whole pallets** (installed area rounded up to full 100, 112 or 120 sq ft pallets, depending on the paver)." },
          { title: "What the install includes", body: "Standard paver installation: labor, leveling and grading, base materials, plate compaction, paver install and a **polymeric sand** finish. It covers any Phoenix Paver or Belgard Dimensions 6 or 12 (price book)." },
          { title: "Base", body: "Base (1/4 minus) is ordered at **1 ton per 110 sq ft** of paver install, rounded up." },
          { title: "Warranty", body: "Pavers and all hardscape: **lifetime** warranty on labor and material. Weeds or grass growing through are never covered." },
        ] },
      ],
    }],
    exam: { questions: [
      q("How are paver products charged on a drawing quote?", ["Exact sq ft", "Rounded up to whole pallets", "Plus 25%"], 1),
      q("What fills the joints on a standard paver install?", ["Polymeric sand", "Gravel", "Mortar"], 0),
      q("Paver warranty?", ["10 years", "20 years", "Lifetime"], 2),
      q("Can we guarantee every paver is the same color?", ["Yes", "No"], 1),
    ] },
  },
  {
    key: "walls", title: "Block Walls & Seat Walls", emoji: "🪨", audience: "everyone", status: "published",
    summary: "Belgard Easton and Weston, Melville, stucco block walls and stacked stone.",
    modules: [{
      title: "Wall products",
      lessons: [
        { title: "Easton and Weston stone", emoji: "🪨", summary: "Our decorative and seat wall blocks.", approval: "pending", minutes: 3, steps: [
          { title: "The blocks", body: "Belgard **Easton** (smooth texture, refined look) and **Weston** (tumbled natural-stone look, double-sided, good for garden walls, pillars, kitchens, planters and fire features). Both are **12\" long x 8\" deep x 4\" tall**, so every layer adds 4\"." },
          { title: "How it's built and priced", body: "Built **with a footing** and no cap. On a drawing quote you draw the wall and set its height: layers = height ÷ 4\" rounded up; blocks bought = blocks laid + 5%, rounded up. Labor is per linear ft per layer, plus the footing per linear ft." },
          { title: "Colors", body: "The drawing tool shows **Sierra, Shaded Gray, Bella, Hickory and Anthracite** (David's swatches).", media: [img("/walls/wall-sierra.jpg", "Sierra"), img("/walls/wall-shaded-gray.jpg", "Shaded Gray"), img("/walls/wall-bella.jpg", "Bella"), img("/walls/wall-hickory.jpg", "Hickory"), img("/walls/wall-anthracite.jpg", "Anthracite")] },
          { title: "Color list check", body: `${C} The old price book listed Bella, Rio, Sonoran Gray, Sierra and Victorian for Easton/Weston. Confirm which colors we actually offer.` },
        ] },
        { title: "Melville, stucco block walls and stacked stone", emoji: "🧱", summary: "Our other wall options.", approval: "pending", minutes: 2, steps: [
          { title: "Melville wall", body: "Smooth texture with a subtle chamfer for a modern look; 4x20x10 block. Colors: Graphite, Hickory, Rio, Sonoran Gray, Bella (price book). The Melville round fire pit is **not** offered." },
          { title: "Stucco block walls and columns", body: `Our install rate sheets include stucco 3 ft (8x8x16 block) and 6 ft block walls and block columns. ${C} What we offer customers, specs, and finishes.` },
          { title: "Stacked stone", body: "Stacked stone facing is offered on BBQ islands and fire pits (see that course)." },
        ] },
      ],
    }],
  },
  {
    key: "pergolas", title: "Pergolas", emoji: "⛱️", audience: "everyone", status: "published",
    summary: "Alumawood solid and lattice pergolas, colors, posts, fans, lights, privacy walls and permits.",
    assign: { roles: SALES, dueDays: 14 },
    modules: [{
      title: "Pergola products",
      lessons: [
        { title: "Solid vs lattice", emoji: "⛱️", summary: "The two tops and what comes with each.", approval: "approved", minutes: 3, steps: [
          { title: "Alumawood", body: "Our pergolas are **aluminum (Alumawood)** with a wood-grain texture: low maintenance, engineered to resist warping, cracking and fading. Custom sizes; includes labor and hardware (price book)." },
          { title: "Solid top", body: "Full shade and weather protection. **Every solid top comes with a full gutter system.** Rafters show only on the two sides, with a ribbed panel underneath. The top cover color is picked separately from the ceiling color." },
          { title: "Lattice top", body: "Open lattice/slatted top for partial shade and more airflow." },
          { title: "Size", body: "Width and depth are the **overall roof size**. That's how Ryze quotes. Beams sit 1 ft in from the front and back edges." },
        ] },
        { title: "Colors, posts and attaching to the house", emoji: "🎨", summary: "The color chart, post rules, and attached options.", approval: "approved", minutes: 3, steps: [
          { title: "Colors", body: "**Slate, Pewter, Ebony, Siennawood, Beachwood, Driftwood, White**. Posts, rafters, ceiling and top cover each get a color.", media: [img("/training/pergola-colors.jpg", "Picking colors in the 3D designer")] },
          { title: "Posts", body: "Posts are set in **24\"x24\"x24\" concrete footings with reinforced steel** (price book). In the designer, posts can move along each beam but must stay **at least 1 ft in from the beam ends**." },
          { title: "Attached to the house", body: "Freestanding, or attached: **straight wall**, or an **L corner** with the house on the left or right. The corner drops the wall-end front post by default." },
        ] },
        { title: "Fans, lights and privacy walls", emoji: "💡", summary: "Add-ons and what the homeowner handles.", approval: "approved", minutes: 2, steps: [
          { title: "Fan and lights", body: "One option each: the **standard 52\" fan** and **standard LED recessed lights**. Wiring is **within the pergola only**: runs are prewired to a post and **the homeowner has a licensed electrician connect it to the home** (price book)." },
          { title: "Privacy walls", body: "2x6 boards running **left to right** (not diagonal), post to post on a side. The height is measured from the top down." },
        ] },
        { title: "Permits", emoji: "📝", summary: "Accept or decline, and what to tell the customer.", approval: "approved", minutes: 2, steps: [
          { title: "Two choices on every pergola quote", body: "- **Accept**: Ryze obtains the permit; the customer pays the city's fees at cost. Fees vary by city, so there's no fixed price (a disclaimer shows on the proposal).\n- **Decline**: the customer takes responsibility for any permits required (Ryze's legal wording shows on the proposal)." },
          { title: "Warranty", body: "Pergolas: **10 years**, labor and material, from job completion." },
        ] },
        { title: "Pergola questions still open", emoji: "❓", summary: "Details waiting on the owner.", approval: "pending", minutes: 1, steps: [
          { title: "Ceiling color on lattice tops", body: `${C} Does a ceiling color apply to lattice tops? The designer only asks for it on solid tops.` },
          { title: "Engineering and spans", body: `${C} Max spans, post sizes, beam sizes and when engineering is needed.` },
        ] },
      ],
    }],
    exam: { questions: [
      q("What comes with every solid-top pergola?", ["A fan", "A full gutter system", "Privacy walls"], 1),
      q("How far in from the beam ends must a post stay?", ["6 inches", "At least 1 ft", "3 ft"], 1),
      q("Who connects the pergola fan and lights to the home's power?", ["Ryze's installer", "The homeowner's licensed electrician", "The city"], 1),
      q("Which way do privacy wall boards run?", ["Diagonal", "Up and down", "Left to right"], 2),
      q("If the customer accepts the permit, who pays the city fees?", ["Ryze", "The customer, at cost", "Nobody"], 1),
    ] },
  },
  {
    key: "bbq", title: "BBQ Islands & Fire Pits", emoji: "🔥", audience: "everyone", status: "published",
    summary: "Warehouse-built islands, finishes, countertops, grills and accessories, and fire pits.",
    assign: { roles: SALES, dueDays: 14 },
    modules: [{
      title: "Islands",
      lessons: [
        { title: "How our islands are built", emoji: "🏗️", summary: "Steel frame, stucco, porcelain tile tops.", approval: "approved", minutes: 3, steps: [
          { title: "Built in our warehouse", body: "Each island is custom-built in our warehouse on a **fully welded steel frame**, then installed on site (price book)." },
          { title: "Sizes and shapes", body: "**3 ft deep** standard. Length in **1 ft steps**. Straight or **L shape**, plus separate islands. Optional **bar seating backsplash**. Each side can be stucco or stacked stone." },
          { title: "What's included", body: "The island structure, finish and installation. **Appliances, grills, doors, drawers and other accessories are separate lines** (price book)." },
        ] },
        { title: "Finishes and countertops", emoji: "🎨", summary: "Stucco, stacked stone and porcelain tile colors.", approval: "approved", minutes: 3, steps: [
          { title: "Stucco", body: "Stucco is standard: **20 numbered colors** or **match the house**. Finish: **Smooth (Freestyle)** or **Textured (Sandblast)**." },
          { title: "Stacked stone", body: "Ravenna Beige, Sierra Sands, Jura Slate, Monterey Black, Midnight Eclipse.", media: [img("/bbq/stone/ravenna-beige.webp", "Ravenna Beige"), img("/bbq/stone/sierra-sands.webp", "Sierra Sands"), img("/bbq/stone/jura-slate.webp", "Jura Slate"), img("/bbq/stone/monterey-black.webp", "Monterey Black"), img("/bbq/stone/midnight-eclipse.webp", "Midnight Eclipse")] },
          { title: "Countertops: porcelain tile", body: "Eclipse Night, Onyx Noir, Milano Night, Luxe Umber, Centennial Gray II, Odessa Beige, Phoenix Sand, Harmony White, Alto Bianco, Alaria.", media: [img("/bbq/counter/eclipse-night.webp", "Eclipse Night"), img("/bbq/counter/onyx-noir.webp", "Onyx Noir"), img("/bbq/counter/milano-night.webp", "Milano Night"), img("/bbq/counter/luxe-umber.webp", "Luxe Umber"), img("/bbq/counter/centennial-gray-ii.webp", "Centennial Gray II"), img("/bbq/counter/odessa-beige.webp", "Odessa Beige"), img("/bbq/counter/phoenix-sand.webp", "Phoenix Sand"), img("/bbq/counter/harmony-white.webp", "Harmony White"), img("/bbq/counter/alto-bianco.webp", "Alto Bianco"), img("/bbq/counter/alaria.webp", "Alaria")] },
        ] },
        { title: "Grills and accessories", emoji: "🍖", summary: "Lion grills, 260 Series doors and drawers, TV wall.", approval: "approved", minutes: 3, steps: [
          { title: "Lion grills", body: "- **L60000 32\"**: 4 cast stainless burners (60,000 BTU), lifetime warranty on the burners, 304-16 gauge stainless, 830 sq in cooking surface, cover included.\n- **L75000 32\"**: 4 burners, rotisserie backburner and kit, interior and exterior lights.\n- **L90000 40\"**: 5 burners, rotisserie backburner and kit, interior and exterior lights.\n\nThe customer picks **propane or natural gas**." },
          { title: "260 Series doors and drawers", body: "20x14 and 24x17 single doors, 25\" and 32\" double doors, 32\" door and double drawer, and a 17x24 roll-out trash/propane drawer. The builder places each one on a side and checks they fit." },
          { title: "Outdoor TV feature wall (add-on)", body: "Welded steel frame with stucco finish. Covers the structure, finish and install only: **TV, mount, electrical and accessories are not included** (price book)." },
          { title: "Gas and electrical", body: `${C} Who runs the gas line and electrical to the island, whether Ryze offers it, and how it's quoted (the price book has a "Gas line" service).` },
        ] },
      ],
    }, {
      title: "Fire pits",
      lessons: [
        { title: "Fire pits", emoji: "🔥", summary: "Same build as our islands.", approval: "pending", minutes: 2, steps: [
          { title: "How they're built", body: "Same materials and build as our islands (stucco or stacked stone, tile cap). **Square or rectangle only**, height up to **20\"**. The cap tile can match the countertop or be its own color. The Melville round fire pit kit is **not** offered." },
          { title: "Gas burner", body: `${C} The fire pit gas burner and its price (the setting is $0 for now).` },
          { title: "Warranty", body: "Outdoor kitchens: **10 years**, labor and material." },
        ] },
      ],
    }],
    exam: { questions: [
      q("What is the island frame made of?", ["Wood", "Welded steel", "Concrete block"], 1),
      q("Standard island depth?", ["2 ft", "3 ft", "4 ft"], 1),
      q("Countertops are…", ["Granite slab", "Porcelain tile", "Poured concrete"], 1),
      q("Fire pit shapes we build", ["Round only", "Square or rectangle", "Any shape"], 1),
      q("Outdoor kitchen warranty", ["5 years", "10 years", "Lifetime"], 1),
    ] },
  },
  {
    key: "landscape", title: "Gravel, Demo, Irrigation, Drainage & Lighting", emoji: "🌵", audience: "everyone", status: "published",
    summary: "The services that go with almost every project.",
    modules: [{
      title: "Site work and extras",
      lessons: [
        { title: "Gravel and demo", emoji: "🪨", summary: "Gravel by the ton and our removal services.", approval: "approved", minutes: 2, steps: [
          { title: "Gravel", body: "Gravel is sold **by the ton**: the drawing tool counts **1 ton per 110 sq ft**, rounded up to a whole ton. The quote line notes the size and color." },
          { title: "Demo services (price book)", body: "- **Grass removal**: removed and disposed; sprinklers removed and capped if needed.\n- **Gravel removal**: relocated or disposed.\n- **Concrete / pavers** and **concrete / paver border** removal: disposed, dump fees included.\n- **Vegetation**: small bushes and trees; large ones need approval.\n- **Stump removal**: ground to grade.\n- **Artificial turf removal** and disposal.\n- **Ground prep** for turf or pavers." },
          { title: "Plants and trees", body: "Trees and plants are warrantied for **30 days**." },
        ] },
        { title: "Irrigation and drainage", emoji: "💧", summary: "Drip lines and drain pipe.", approval: "approved", minutes: 2, steps: [
          { title: "Irrigation line", body: "**Polytube drip line**, including trenching and backfill, priced per linear ft. Check that the valve is near the timer (price book)." },
          { title: "Drain pipe", body: "**3\" drain pipe** with the piping, catch basin and end cap with release valve, priced per linear ft (price book)." },
        ] },
        { title: "Outdoor lighting", emoji: "💡", summary: "Fixtures, transformer and what the install covers.", approval: "approved", minutes: 2, steps: [
          { title: "Fixtures", body: "- **Path light** (Sollos, traditional design).\n- **Accent up light** (Sollos bronze bullet).\n- **7\" ledge light** (under the capstone, 3 W LED).\n- **LP 300 W multi-tap transformer** (12 volt).\n- **12-2 low voltage wire** connects every light to the transformer." },
          { title: "What the install covers", body: "Trenching, hooking up the wires to the fixtures, backfilling, mounting the transformer on the wall and programming it (price book)." },
          { title: "Warranty", body: "Outdoor lighting: **5 years**." },
        ] },
      ],
    }],
  },
];

// ───────────────────────── 3. Installation and Service Standards ─────────────────────────
const photosStep: AcademyStep = { title: "Photos", body: "Take the required photos in RyzeOS on the job: the same angles as the site survey, every work area, and a wide shot of the finished project. The \"Completed photos\" checklist step waits for them." };
const installs: SeedCourse[] = [
  {
    key: "install-turf", title: "Install Standards: Turf & Putting Greens", emoji: "🌱", audience: "everyone", status: "draft",
    summary: "How Ryze installs turf and putting greens, start to finish.",
    assign: { roles: ["installer", "production_manager"], dueDays: 14 },
    modules: [{
      title: "Turf install",
      lessons: [
        { title: "What the install includes", emoji: "📦", summary: "What we promise the customer.", approval: "approved", minutes: 1, steps: [
          { title: "From the price book", body: "Turf installation includes: labor, base materials, plate compaction, nails, cutting turf edges and seams if needed, and a power broom finish. Putting greens add the cup and flag install." },
          { title: "Materials ordered", body: "- **Turf**: ordered by the roll (15 ft wide) from the cut list on the work order.\n- **Base (1/4 minus)**: 1 ton per 110 sq ft, rounded up.\n- **Infill**: 1 bag per 25 sq ft, rounded down, the kind on the quote." },
        ] },
        { title: "Turf install step by step", emoji: "🛠️", summary: "Every step, in order.", approval: "pending", minutes: 5, steps: [
          { title: "1. Before you start", body: `Check the work order: areas, turf, infill, roll cut list and blade direction. ${C} Utility locate (811), sprinkler shut-off, and walking the job with the customer.` },
          { title: "2. Demo and excavation", body: `Remove what the quote lists (grass, gravel, old turf). ${C} Excavation depth, how far past the edges, and haul-off.` },
          { title: "3. Irrigation", body: `${C} How sprinklers in the turf area are capped or converted, and drip lines rerouted.` },
          { title: "4. Base and compaction", body: `${C} Base depth, grading and slope for drainage, watering and number of plate compactor passes, weed barrier (yes/no).` },
          { title: "5. Lay the turf", body: `All rolls run **the same direction** (directional blades), following the cut list. ${C} Seam method (tape and glue), nail type and spacing, edge finishing against walls, borders and planters.` },
          { title: "6. Infill and finish", body: `${C} Spreading the infill, power brooming, and final rinse.` },
          { title: "7. Clean up and walk-through", body: `${C} Clean-up standard and the final walk-through with the customer.` },
          photosStep,
        ] },
        { title: "Putting green specifics", emoji: "⛳", summary: "What's different on a green.", approval: "pending", minutes: 2, steps: [
          { title: "Cups and contours", body: `${C} Cup placement, contours/undulation, fringe, and infill amount (Happy Putt calls for 2.5 lbs per sq ft).` },
        ] },
      ],
    }],
  },
  {
    key: "install-hardscape", title: "Install Standards: Pavers & Walls", emoji: "🧱", audience: "everyone", status: "draft",
    summary: "How Ryze installs pavers, travertine, borders, coping and block walls.",
    assign: { roles: ["installer", "production_manager"], dueDays: 14 },
    modules: [{
      title: "Pavers",
      lessons: [
        { title: "What the paver install includes", emoji: "📦", summary: "What we promise the customer.", approval: "approved", minutes: 1, steps: [
          { title: "From the price book", body: "Standard paver installation includes labor, leveling and grading, base materials, plate compaction, paver install and a polymeric sand finish. Travertine installation includes base, polysand infill, leveling and the standard 12x12, 6x12, 6x6 pattern." },
          { title: "Materials ordered", body: "Pavers: installed sq ft rounded up to whole pallets. Base (1/4 minus): 1 ton per 110 sq ft, rounded up." },
        ] },
        { title: "Paver install step by step", emoji: "🛠️", summary: "Every step, in order.", approval: "pending", minutes: 5, steps: [
          { title: "1. Layout", body: `${C} Marking out the area, pattern start point, and checking against the drawing.` },
          { title: "2. Excavation", body: `${C} Excavation depth for patios vs driveways, slope away from the house.` },
          { title: "3. Base", body: `${C} Base depth, lifts, watering and compaction, bedding sand (yes/no and depth).` },
          { title: "4. Laying and cuts", body: `${C} Pattern, cutting method, border/edge restraint.` },
          { title: "5. Compaction and polymeric sand", body: `${C} Final compaction, sweeping in the polymeric sand, wetting and curing.` },
          photosStep,
        ] },
      ],
    }, {
      title: "Walls",
      lessons: [
        { title: "Block wall install", emoji: "🪨", summary: "Easton and Weston walls.", approval: "pending", minutes: 3, steps: [
          { title: "What we know", body: "Easton/Weston blocks are 12\"L x 8\"D x 4\"H, laid in 4\" layers, **with a footing and no cap**. Blocks ordered = blocks laid + 5%." },
          { title: "Step by step", body: `${C} Footing size and depth, first course leveling, adhesive between courses, backfill and drainage behind seat walls.` },
          photosStep,
        ] },
      ],
    }],
  },
  {
    key: "install-pergola", title: "Install Standards: Pergolas", emoji: "⛱️", audience: "everyone", status: "draft",
    summary: "From the site visit to the finished pergola.",
    assign: { roles: ["pergola_installer", "production_manager"], dueDays: 14 },
    modules: [{
      title: "Pergola install",
      lessons: [
        { title: "The pergola board", emoji: "📋", summary: "How a pergola job moves.", approval: "approved", minutes: 2, steps: [
          { title: "Stages", body: "A signed contract with a pergola lands on the **Pergola installs** board and its purchase order is drafted right away. Stages: **Site visit needed → Site visit scheduled → Install date scheduled → In production → Install completed**. Booking a date moves it forward." },
          { title: "Your plan", body: "Each install has a **to-scale build sheet** (top, front and side views with sizes, post spots, fan and light spots, and colors). Save it as a picture or print it." },
        ] },
        { title: "Pergola install step by step", emoji: "🛠️", summary: "Every step, in order.", approval: "pending", minutes: 5, steps: [
          { title: "1. Site visit", body: `${C} What gets checked on the site visit (measurements, slope, attachment surface, permit needs).` },
          { title: "2. Footings", body: `Posts are set in **24"x24"x24" concrete footings with reinforced steel** (price book). ${C} Rebar layout, concrete mix and cure time, inspections.` },
          { title: "3. Posts, beams and rafters", body: `Beams sit 1 ft in from the front and back edges; posts stay at least 1 ft in from the beam ends. ${C} Assembly order, fasteners, attaching to the house (ledger).` },
          { title: "4. Top", body: `Solid tops get a full gutter system. ${C} Panel install, sealing, gutter and downspout placement; lattice spacing.` },
          { title: "5. Fan, lights and privacy walls", body: `Fan and light runs are prewired to a post; the homeowner's licensed electrician connects to the house. Privacy wall boards run left to right. ${C} Wiring method and board fastening.` },
          photosStep,
        ] },
      ],
    }],
  },
  {
    key: "install-bbq", title: "Install Standards: BBQ Islands & Fire Pits", emoji: "🔥", audience: "everyone", status: "draft",
    summary: "Warehouse build, delivery and on-site install.",
    assign: { roles: ["installer", "production_manager"], dueDays: 14 },
    modules: [{
      title: "Islands and fire pits",
      lessons: [
        { title: "Ordering ahead", emoji: "📦", summary: "Why kitchens start in To Order.", approval: "approved", minutes: 1, steps: [
          { title: "To Order stage", body: "Jobs with a BBQ island start in the **To Order** production stage so the build and appliances get ordered early. The builder drawing (to-scale plan, cook-side view with cutouts and doors) is on the job page." },
        ] },
        { title: "Island build and install step by step", emoji: "🛠️", summary: "Every step, in order.", approval: "pending", minutes: 5, steps: [
          { title: "1. Warehouse build", body: `Fully welded steel frame built to the builder drawing. ${C} Frame materials, cutout tolerances, backer board.` },
          { title: "2. Finish", body: `${C} Stucco process (scratch/brown/color coats), stacked stone install, porcelain tile countertop install.` },
          { title: "3. Delivery and setting", body: `${C} Pad requirements, delivery and leveling on site.` },
          { title: "4. Appliances and utilities", body: `${C} Who installs the grill, doors and drawers, and who connects gas and electrical.` },
          photosStep,
        ] },
      ],
    }],
  },
  {
    key: "install-site", title: "Install Standards: Gravel, Irrigation, Drainage & Lighting", emoji: "🌵", audience: "everyone", status: "draft",
    summary: "How we do the site work that goes with most jobs.",
    modules: [{
      title: "Site work",
      lessons: [
        { title: "Site work step by step", emoji: "🛠️", summary: "Gravel, drip, drains and lights.", approval: "pending", minutes: 4, steps: [
          { title: "What's included (price book)", body: "- Irrigation line: polytube drip, trenching and backfill.\n- Drain pipe: 3\" pipe, catch basin, end cap with release valve.\n- Lighting: trenching, wire hookup to fixtures, backfill, transformer mounted on the wall and programmed." },
          { title: "Gravel", body: `Ordered at 1 ton per 110 sq ft. ${C} Weed barrier, gravel depth, and how it's spread and finished.` },
          { title: "Irrigation and drainage", body: `${C} Trench depth, emitter layout, drain slope and outlet.` },
          { title: "Lighting", body: `${C} Wire depth, fixture spacing, transformer timer setup.` },
        ] },
      ],
    }],
  },
  {
    key: "warranty", title: "Warranty & Service Calls", emoji: "🛡️", audience: "everyone", status: "published",
    summary: "What's covered, for how long, and how service calls work.",
    assign: { roles: ["sales_rep", "sales_manager", "office", "production_manager"], dueDays: 21 },
    modules: [{
      title: "Warranty",
      lessons: [
        { title: "Warranty by product", emoji: "🛡️", summary: "How long each product is covered.", approval: "approved", minutes: 2, steps: [
          { title: "Labor and material", body: "- **Pavers and all hardscape**: lifetime\n- **Turf**: 20 years\n- **Outdoor kitchens**: 10 years\n- **Pergolas**: 10 years\n- **Outdoor lighting**: 5 years\n- **Trees and bushes**: 30 days\n\nThe warranty starts when the job is **completed**." },
          { title: "Never covered", body: "**Weeds or grass growing through any product.** Ryze's terms also exclude damage from owner misuse and acts of God / natural disasters." },
        ] },
        { title: "Service calls", emoji: "🔧", summary: "Who schedules them and what's charged.", approval: "approved", minutes: 2, steps: [
          { title: "Who handles it", body: "The **project manager** schedules warranty and repair calls. Service calls live in **Service** and on the Production board's Service Calls column." },
          { title: "When it isn't covered", body: "A **$100 assessment fee** plus labor and materials." },
        ] },
      ],
    }],
    exam: { questions: [
      q("Turf warranty?", ["10 years", "20 years", "Lifetime"], 1),
      q("Paver warranty?", ["20 years", "Lifetime", "5 years"], 1),
      q("When does the warranty start?", ["At signing", "At job completion", "At final payment"], 1),
      q("Fee for a service call that isn't covered?", ["Free", "$100 assessment plus labor and materials", "$250 flat"], 1),
    ] },
  },
];

// ───────────────────────── 4. The Ryze Sales Process ─────────────────────────
const salesProcess: SeedCourse[] = [
  {
    key: "sales-process", title: "The Ryze Sales Process", emoji: "🤝", audience: "team", status: "published",
    summary: "From the booked appointment to the signed contract, deposit and install date.",
    assign: { roles: SALES, dueDays: 10 },
    modules: [
      {
        title: "Before the appointment",
        lessons: [
          { title: "Where our appointments come from", emoji: "📣", summary: "Lead sources, setters, confirmations and assignments.", approval: "approved", minutes: 2, steps: [
            { title: "Lead sources", body: "Leads come from the **events team**, **Google Local Services Ads** and **Meta**. Every lead has a lead source." },
            { title: "Booked, confirmed, assigned", body: "Setters book the appointment with the rep left blank. The office **confirms** it (customers also get a day-before Confirm / Reschedule message) and **reps are assigned the night before**. You get a phone alert when you're assigned and a 6:30 AM summary of your day." },
            { title: "Meet your rep", body: "When you're assigned, the customer gets a \"Meet your rep\" text and email with **your photo and bio**, so keep them friendly and current." },
          ] },
          { title: "Prepare for the appointment", emoji: "🧳", summary: "What to review and bring.", approval: "pending", minutes: 2, steps: [
            { title: "Review the customer", body: "Open the customer: project interests, notes, the **qualifying answers** (timeline, budget, decision makers, cash or financing) and any photos." },
            { title: "On my way", body: "Tap **On my way** on the appointment to text and email the customer your ETA (15 / 30 / 45 / 60 min)." },
            { title: "What to bring", body: `${C} The samples, measuring tools (Moasure, wheel) and materials every rep should have in the car.` },
            { title: "Both decision makers", body: `${C} Ryze's rule on confirming both decision makers will be there, and what to do if one isn't.` },
          ] },
        ],
      },
      {
        title: "In the home",
        lessons: [
          { title: "Discovery and qualifying", emoji: "🔎", summary: "Learn what they want and why.", approval: "pending", minutes: 3, steps: [
            { title: "The questions RyzeOS tracks", body: "- **Timeline**: 0-3 months, 3-6 months, longer.\n- **Estimated budget**.\n- **Both decision makers** present: yes or no.\n- Project types, homeowner, **cash or financing**.\n\nA lead with 0-6 months + a budget + both decision makers is **⭐ Qualified**." },
            { title: "Go deeper", body: "Ask how they'll use the space (kids, pets, entertaining, shade), what bothers them about the yard today, HOA rules, and what they've seen that they like." },
            { title: "Ryze's discovery flow", body: `${C} The order Ryze wants discovery done (rapport, tour, needs, budget), and the must-ask questions.` },
          ] },
          { title: "Measure, photograph and design", emoji: "📐", summary: "Site photos, the drawing tool and the 3D designers.", approval: "approved", minutes: 3, steps: [
            { title: "Yard photos", body: "Take **at least 3 yard photos** on the quote before you can Present or Send it." },
            { title: "Draw the yard", body: "Use the **Ryze Design Tool**: draw the areas on the satellite view, fill each with a product, and the quote fills itself (turf by the roll, pavers by the pallet, gravel by the ton, walls by the block). Every drawing quote also gets **Operations & Logistics** once.", media: [img("/training/drawing-quote.jpg", "Drawing to quote", true), go("/design", "Open the Ryze Design Tool")] },
            { title: "Pergolas and kitchens in 3D", body: "Design pergolas and BBQ islands / fire pits in 3D. A pergola quote can't be sent until its checklist is done (size, top, colors, fan and lights).", media: [img("/training/pergola-designer.jpg", "Pergola designer", true), img("/training/bbq-builder.jpg", "BBQ builder", true)] },
          ] },
        ],
      },
      {
        title: "Proposal and close",
        lessons: [
          { title: "Present the proposal", emoji: "▶️", summary: "Present mode, choices and upgrades.", approval: "approved", minutes: 3, steps: [
            { title: "Present", body: "Tap **▶ Present** on the quote: the presentation slides play, then the proposal. Customers see **quantities, not line prices**; totals and the price difference of choices and upgrades still show.", media: [img("/training/proposal-top.jpg", "The proposal", true)] },
            { title: "Choices and upgrades", body: "Choice groups let the customer pick one option (for example the turf); optional upgrades can be added on the spot. Color picks save as they tap." },
            { title: "Sign-today offer", body: "A sign-today incentive can be set on the quote; it needs manager approval." },
          ] },
          { title: "Deposit and financing", emoji: "💳", summary: "50% card/check, 10% GoodLeap, and approvals.", approval: "approved", minutes: 3, steps: [
            { title: "Deposits", body: "- **Card or check: 50%** of the contract price at signing.\n- **GoodLeap financing: 10% down**; GoodLeap finances the rest.\n- **Skipping the deposit needs manager approval** before the deal moves on.", media: [img("/training/pay-choice.jpg", "Pay choice", true)] },
            { title: "GoodLeap", body: "Pick the GoodLeap plan on the quote. **Discount + GoodLeap dealer fees can't go over 15%** of the project (RyzeOS warns you). GoodLeap pays Ryze only after the job is complete and submitted for funding." },
            { title: "If GoodLeap doesn't approve", body: "Tap **GoodLeap didn't approve** on the contract to switch to cash or try another lender (when the office has added others)." },
          ] },
          { title: "Sign and book the install", emoji: "✍️", summary: "One signature, deposit, then the install date.", approval: "approved", minutes: 2, steps: [
            { title: "One signature", body: "Approving the proposal signs the contract (terms + agree box + signature). Then the pay choice, the deposit, financing, and **you pick the install date** (customers can't).", media: [img("/training/proposal-sign.jpg", "Sign", true), img("/training/install-date.jpg", "Install date", true)] },
            { title: "Closed Won", body: "Deposit in (or waiver approved) + financing approved + install date = **Closed Won**. The job lands in production (Scheduled By Rep) and a 🎉 SOLD card posts in #show-me-the-money." },
          ] },
        ],
      },
      {
        title: "After the appointment",
        lessons: [
          { title: "No sale? Follow up", emoji: "🔁", summary: "Check-ins, follow-ups and Rehash.", approval: "approved", minutes: 2, steps: [
            { title: "No-sale check-in", body: "After an appointment that didn't sign, answer **How did it go?** on the customer page: decision makers there, the objection, a follow-up date (it makes you a task), price quoted and how likely they are." },
            { title: "Rehash", body: "Deals with no activity for **72 hours** move to **Rehash** automatically." },
          ] },
          { title: "After the sale", emoji: "💰", summary: "Change orders and your commission.", approval: "approved", minutes: 2, steps: [
            { title: "Change orders", body: "Add-ons after signing are **change orders** linked to the job; the customer signs them." },
            { title: "Commission", body: "**10% of the gross contract**, paid after the project is **completed and the money is collected**. Deductions logged by the PM come off it. See **My commissions**." },
          ] },
        ],
      },
    ],
    exam: { questions: [
      q("Deposit for a card or check deal?", ["10%", "50%", "100%"], 1),
      q("Deposit for a GoodLeap deal?", ["10%", "25%", "50%"], 0),
      q("Max discount + GoodLeap fees?", ["10%", "15%", "25%"], 1),
      q("Who picks the install date?", ["The customer", "The rep", "The PM"], 1),
      q("How many yard photos before you can present?", ["1", "3", "10"], 1),
      q("Rep commission?", ["8% at signing", "10% of gross after completion and collection", "12% of profit"], 1),
      q("When does a quiet deal move to Rehash?", ["24 hours", "72 hours", "2 weeks"], 1),
    ] },
  },
  {
    key: "pricing-guide", title: "Ryze Pricing Guide", emoji: "💲", audience: "team", status: "published",
    summary: "How each product is priced. The price book is always the final word.",
    assign: { roles: SALES, dueDays: 14 },
    modules: [{
      title: "Pricing",
      lessons: [
        { title: "Pergola pricing", emoji: "⛱️", summary: "Per sq ft roof plus add-ons.", approval: "approved", minutes: 2, steps: [
          { title: "Customer prices", body: "- Roof: **$59 per sq ft** (solid or lattice)\n- Attached to the house: **+$500**\n- Height: no effect\n- Posts: **$379 each**\n- Fan: **$650** (wiring within the pergola only)\n- Lights: **$200 each**\n- Privacy wall: **$40 per sq ft**\n- Permit: Accept ($0 on the quote, city fees billed at cost) or Decline\n\nThe 3D designer writes these onto the quote. Managers can change them in Settings › Pergola designer." },
        ] },
        { title: "BBQ island and fire pit pricing", emoji: "🔥", summary: "Per linear ft plus finishes.", approval: "approved", minutes: 2, steps: [
          { title: "Customer prices", body: "- Island: **$675 per linear ft** at 3 ft deep, stucco standard\n- Stacked stone: **+$65 per sq ft** of facing\n- Bar seating backsplash: **+$20 per linear ft**\n- L shape: linear ft of both legs\n- Fire pit: priced like an island, per linear ft of **outside perimeter**\n- Grills, doors, drawers, TV wall: their own price book lines" },
        ] },
        { title: "Turf, pavers, walls and gravel", emoji: "📐", summary: "How the drawing tool counts.", approval: "approved", minutes: 2, steps: [
          { title: "How quantities are counted", body: "- **Turf**: labor on installed sq ft + turf on the **full rolls** bought (15 ft x roll length).\n- **Pavers**: labor on installed sq ft + pavers on **whole pallets**.\n- **Easton/Weston walls**: blocks (+5%), labor per ft per layer, and a footing per ft.\n- **Gravel**: 1 ton per 110 sq ft, rounded up.\n- **Operations & Logistics**: once on every drawing quote (standard or outskirts by the property's area)." },
          { title: "Where prices come from", body: "Prices come from the **price book**. Don't quote from memory: numbers change." },
        ] },
        { title: "Discounts", emoji: "🏷️", summary: "Your limits.", approval: "approved", minutes: 1, steps: [
          { title: "15% cap", body: "Your discount **plus GoodLeap dealer fees** can't go over **15%** of the project. A sign-today incentive needs manager approval." },
        ] },
      ],
    }],
  },
];

// ───────────────────────── 5. Advanced Sales Mastery ─────────────────────────
const objection = (title: string, emoji: string, what: string): SeedLesson => ({
  title, emoji, summary: what, approval: "pending", minutes: 2, steps: [
    { title: "Listen first", body: "Let them finish, repeat the concern back in your own words, and ask a question to find what's really behind it before you answer." },
    { title: "Ryze's talk track", body: `${C} The words Ryze wants reps to use for "${title.replace(/^"|"$/g, "")}", with a real example from a top rep.` },
    { title: "Log it", body: "If they still don't sign, pick this objection in the no-sale check-in so the team can see what's costing deals." },
  ],
});
const advanced: SeedCourse[] = [
  {
    key: "objections", title: "Objection Handling", emoji: "🛡️", audience: "team", status: "published",
    summary: "The objections we hear most, and how to answer them the Ryze way.",
    modules: [{
      title: "The common objections",
      lessons: [
        objection("\"The price is too high\"", "💸", "Price too high."),
        objection("\"We're getting other quotes\"", "🛒", "Shopping around."),
        objection("\"I need to talk to my spouse\"", "👫", "Needs to talk to spouse / partner."),
        objection("\"We're not ready yet\"", "⏳", "Not ready / timing."),
        objection("\"Financing didn't work\"", "🏦", "Financing didn't work."),
        objection("\"We want to think it over\"", "🤔", "Wants to think it over."),
        objection("\"We need HOA approval\"", "🏘️", "Needs HOA approval."),
      ],
    }],
  },
  {
    key: "negotiation-closing", title: "Negotiation & Closing", emoji: "🏁", audience: "team", status: "published",
    summary: "Holding value, using your discount room well, and asking for the sale.",
    modules: [{
      title: "Negotiation and closing",
      lessons: [
        { title: "Your negotiating room", emoji: "🏷️", summary: "What you can give and what needs approval.", approval: "approved", minutes: 2, steps: [
          { title: "Limits", body: "Discount + GoodLeap dealer fees ≤ **15%**. A sign-today incentive needs **manager approval**. Skipping a deposit needs **manager approval**." },
          { title: "Trade, don't give", body: "If you give something, get something: signing today, a smaller scope, cash instead of financing." },
        ] },
        { title: "Closing the Ryze way", emoji: "✍️", summary: "Asking for the sale.", approval: "pending", minutes: 2, steps: [
          { title: "Ryze's close", body: `${C} The closing approach Ryze teaches (assumptive close, choice close, sign-today offer), and the exact words.` },
          { title: "Practice it", body: "Practice closing with an AI homeowner in **Sales practice**.", media: [go("/academy/roleplay", "Open Sales practice")] },
        ] },
      ],
    }],
  },
];

// ───────────────────────── 7. Operations and Project Management ─────────────────────────
const ops: SeedCourse[] = [{
  key: "operations", title: "Production & Project Management", emoji: "🏗️", audience: "team", status: "published",
  summary: "How a sold job moves through production in RyzeOS.",
  assign: { roles: ["production_manager", "office"], dueDays: 14 },
  modules: [{
    title: "Production",
    lessons: [
      { title: "The production pipeline", emoji: "🛠️", summary: "Every stage from sold to closed out.", approval: "approved", minutes: 2, steps: [
        { title: "Stages", body: "**Scheduled By Rep → Intro call made → Pre-Production → Materials Pending → Materials ordered → In Progress → On Hold → Completed/Payment Pending → Closed Out** (or Cancelled). Service Calls have their own column." },
        { title: "Special boards", body: "BBQ islands start in **To Order**. Pergolas go to the **Pergola installs** board." },
      ] },
      { title: "Purchase orders and vendors", emoji: "📦", summary: "Automatic POs and the base rules.", approval: "approved", minutes: 3, steps: [
        { title: "Automatic drafts", body: "When a job enters **Materials Pending**, RyzeOS drafts a PO per vendor with **product lines only** (no labor). When all POs are sent, the job moves to Materials ordered." },
        { title: "Vendors", body: "Main vendors: **Moon Valley Nursery, Ewing, TurfHub**, plus Misc. Each price book item has its vendor and an ordering formula." },
        { title: "Rules", body: "- 1/4 minus base: **1 ton per 110 sq ft** of turf or paver install, rounded up.\n- Infill: **1 bag per 25 sq ft**, rounded down.\n- Turf: by the roll from the cut list.\n- Pavers: whole pallets." },
      ] },
      { title: "Commissions and sub pay", emoji: "🧾", summary: "What the PM finalizes.", approval: "approved", minutes: 2, steps: [
        { title: "Rep commission", body: "10% of the gross contract after completion and collection. The PM logs deductions on the job and finalizes payouts." },
        { title: "Sub pay", body: "Each crew is on **Pricing Tier 1** or **Pricing Tier 2**; the rates are in Settings › Crews." },
      ] },
      { title: "Running a job day to day", emoji: "📋", summary: "PM routines.", approval: "pending", minutes: 2, steps: [
        { title: "Intro call", body: `${C} What the PM covers on the intro call with the customer.` },
        { title: "Site checks", body: `${C} How often the PM visits jobs and what gets checked.` },
        { title: "Close-out", body: `${C} Final walk-through, punch list and collecting final payment.` },
      ] },
    ],
  }],
}];

// ───────────────────────── 8. Leadership and Management Development ─────────────────────────
const leadership: SeedCourse[] = [{
  key: "leadership", title: "Leading a Ryze Team", emoji: "🧭", audience: "managers", status: "draft",
  summary: "Coaching, accountability and the numbers that matter.",
  modules: [{
    title: "Leadership",
    lessons: [
      { title: "Managing with RyzeOS", emoji: "📈", summary: "Reports, leaderboard and training.", approval: "approved", minutes: 2, steps: [
        { title: "Your tools", body: "- **Reports**: sales, setters, lead sources and lead quality.\n- **Leaderboard**: who's selling.\n- **Ryze Academy › Team**: completion, quiz scores, overdue training and certificates for your people." },
      ] },
      { title: "Coaching your people", emoji: "🗣️", summary: "One-on-ones and ride-alongs.", approval: "pending", minutes: 2, steps: [
        { title: "Ryze's coaching rhythm", body: `${C} How often managers hold one-on-ones, ride along, and review numbers.` },
      ] },
      { title: "Team meetings", emoji: "👥", summary: "Running a good meeting.", approval: "pending", minutes: 2, steps: [
        { title: "Meeting format", body: `${C} Ryze's weekly meeting agenda and scorecard.` },
      ] },
    ],
  }],
}];

// ───────────────────────── 9. Safety and Compliance ─────────────────────────
const safety: SeedCourse[] = [{
  key: "safety", title: "Job Site Safety & Compliance", emoji: "🦺", audience: "everyone", status: "draft",
  summary: "Licensing, permits, deliveries, and staying safe on site.",
  modules: [{
    title: "Compliance",
    lessons: [
      { title: "License, contracts and permits", emoji: "📜", summary: "What every contract carries.", approval: "approved", minutes: 2, steps: [
        { title: "License", body: "Ryze's Arizona ROC license is **#343847**; it's on every quote and contract." },
        { title: "Permits", body: "Pergola and gas line quotes carry a permit choice: **Accept** (Ryze obtains it, customer pays city fees at cost) or **Decline** (customer responsible)." },
        { title: "Deliveries", body: "From Ryze's terms: deliveries can come **up to 72 hours before** the install; leftover materials are removed **within 72 hours** of completion; deliveries are **curbside** unless there's double-gate access and the homeowner allows equipment on the property." },
      ] },
      { title: "Staying safe on site", emoji: "🦺", summary: "PPE, tools and utilities.", approval: "pending", minutes: 2, steps: [
        { title: "Call before you dig", body: `${C} Ryze's procedure for utility locates (Arizona 811) before digging: who calls and how far ahead.` },
        { title: "Protective gear", body: `${C} Required PPE (eye, hearing, gloves, boots) and heat safety in summer.` },
        { title: "Tools and equipment", body: `${C} Rules for saws, compactors and trailers.` },
        { title: "Incidents", body: `${C} What to do and who to call if someone is hurt or property is damaged.` },
      ] },
    ],
  }],
}];

export const SEED_CATEGORIES: SeedCategory[] = [
  { slug: "culture", name: "Company Culture and Onboarding", emoji: "🌅", color: "#7c3aed", description: "Who we are, how we work, and your first days at Ryze.", courses: culture },
  { slug: "products", name: "Product Knowledge", emoji: "🧱", color: "#0891b2", description: "Everything Ryze sells: options, colors, specs and warranties.", courses: products },
  { slug: "installs", name: "Installation and Service Standards", emoji: "🛠️", color: "#ea580c", description: "How every install is done the Ryze way, and how we handle service.", courses: installs },
  { slug: "sales", name: "The Ryze Sales Process", emoji: "🤝", color: "#16a34a", description: "From booked appointment to signed contract, deposit and install date.", courses: salesProcess },
  { slug: "advanced-sales", name: "Advanced Sales Mastery", emoji: "🏆", color: "#db2777", description: "Objections, negotiation, closing, and practice with an AI homeowner.", courses: advanced },
  { slug: "ryzeos", name: "RyzeOS Software Training", emoji: "📱", color: "#4f46e5", description: "Step-by-step lessons with pictures of the real screens.", courses: [] },
  { slug: "operations", name: "Operations and Project Management", emoji: "🏗️", color: "#ca8a04", description: "Production, purchasing, scheduling and payouts.", courses: ops },
  { slug: "leadership", name: "Leadership and Management Development", emoji: "🧭", color: "#475569", description: "Coaching, accountability and running a team.", courses: leadership },
  { slug: "safety", name: "Safety and Compliance", emoji: "🦺", color: "#dc2626", description: "Licensing, permits, and staying safe on the job.", courses: safety },
];

/** AI roleplay homeowners. The AI plays them; the rep practices. */
export const SEED_SCENARIOS = [
  { key: "family-turf", title: "Young family, turf for kids and a dog", focus: "discovery", difficulty: 1,
    persona: "You are Megan, early 30s, in Gilbert. Two kids under 8 and a big dog. The backyard is dead grass and dirt; the dog tracks mud inside. You want artificial turf but you're worried it gets too hot and about the dog smell. You haven't thought about budget much; your husband Chris is at work but you two already agreed to do something this spring. Friendly and chatty, but you only share details when asked good questions." },
  { key: "price-shopper", title: "Price shopper with three other quotes", focus: "objections", difficulty: 2,
    persona: "You are Robert, 50s, in Chandler. You want pavers on the back patio (about 500 sq ft) and a small turf area. You already have two other quotes and a third coming, and one is a lot cheaper. You're polite but skeptical, you say \"I need to compare\" and \"your price is high\" more than once. You respond to clear value (warranty, quality, how the install is done) and to being treated with respect, not pressure." },
  { key: "pergola-spouse", title: "Pergola for shade, spouse not home", focus: "closing", difficulty: 2,
    persona: "You are Linda, 40s, in Mesa. Your west-facing patio is unusable in the afternoon; you want a pergola. You love the 3D design. Your wife Dana isn't home and you say you need to talk to her before signing anything. If the rep handles it well (for example calling Dana, or setting a firm next step), you'll move forward." },
  { key: "retired-financing", title: "Retired couple, full backyard, financing", focus: "presentation", difficulty: 2,
    persona: "You are Frank and Joan (the AI speaks as Frank), late 60s, in Sun City. You want a full backyard: turf, a paver patio and lighting. You're on a fixed income and interested in a monthly payment. You ask lots of questions about how long things last and what happens if something goes wrong. You like clear, slow explanations." },
  { key: "tough-negotiator", title: "Tough negotiator who wants 25% off", focus: "negotiation", difficulty: 3,
    persona: "You are Marcus, 40s, a business owner in Scottsdale. You want a BBQ island and fire pit. You like the design but immediately ask for 25% off and say a friend got a big discount. You push hard, test whether the rep will cave, and respect a rep who holds value and trades instead of just dropping the price." },
  { key: "kitchen-hoa", title: "Outdoor kitchen dreamer with an HOA", focus: "full", difficulty: 3,
    persona: "You are Priya, 30s, in Queen Creek, with a new build. You want an L-shaped BBQ island, pergola and turf. Your HOA requires approval and you're worried about delays and permits. You're excited but cautious about the total price and the timeline. You need the rep to run the whole appointment: build rapport, discover, present, handle the HOA concern, and ask for the sale." },
];
