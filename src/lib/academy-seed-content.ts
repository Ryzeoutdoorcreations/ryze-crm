/**
 * Ryze Academy starting content (2026-12-05). Loaded ONCE into the database by src/lib/academy-seed.ts; after that
 * Owner/Admin edit everything in the app and this file is not read again (new installs only).
 *
 * Sources, so nothing is made up: David's decisions saved while building RyzeOS (pricing, colors, warranty lengths,
 * deposit and commission rules, pergola/BBQ/wall rules), Ryze's own price book descriptions (from Jobber), the
 * vendor/purchase order rules, and how the app works. Content audit 2026-12-07 (David): every "TO CONFIRM"
 * placeholder was resolved from David's supplied curricula (company history, core values, tagline, warranties, sales
 * policies) or removed where no company policy was supplied. Nothing here is pending.
 */
import type { AcademyStep, Audience, CourseStatus, Quiz } from "./academy";

export type SeedLesson = { title: string; emoji: string; summary: string; minutes?: number; approval: "approved" | "pending"; steps: AcademyStep[]; quiz?: Quiz; legacySlug?: string };
export type SeedModule = { title: string; summary?: string; lessons: SeedLesson[] };
export type SeedCourse = {
  key: string; title: string; summary: string; emoji: string; audience: Audience; status: CourseStatus;
  modules: SeedModule[]; exam?: Quiz; assign?: { roles: string[]; dueDays: number };
};
export type SeedCategory = { slug: string; name: string; emoji: string; description: string; color: string; courses: SeedCourse[] };

/** From David's Ryze 10-Step Sales Process curriculum (Company Story), word for word. */
export const RYZE_HISTORY = "Ryze originally started as a wholesale artificial turf company selling artificial turf directly to homeowners and contractors.\n\nDuring the first few years, particularly during COVID, homeowners increasingly returned with complaints about their installations. They experienced visible seams, edges lifting, turf wrinkling, and contractors failing to respond.\n\nThe installation division was created to provide the same quality of workmanship as the quality of products being sold and to stand behind the installation.\n\nThe company eventually expanded into complete outdoor living transformations and became Ryze Outdoor Creations.";
export const RYZE_VALUES = ["Strive To Be The Best", "Bring Energy & Intention Everyday", "No Excuses, Show Up", "Have An Open Mind", "Team Over Self"];
export const RYZE_TAGLINE = "More Than a Backyard — It's a Lifestyle.";
/** Warranties from David's Product Knowledge & Installation Standards curriculum. */
export const RYZE_WARRANTIES = "- **Artificial turf**: 20-year labor and material warranty (all seven Ryze turf products).\n- **Pavers and hardscapes**: lifetime workmanship and labor.\n- **Pergolas** (Duralum): 10-year Ryze warranty plus the manufacturer's limited lifetime warranty.\n- **Outdoor kitchens**: custom-built in-house on welded 1\" × 1\" square tubing, 10-year warranty.\n- **Landscape lighting**: 2-year manufacturer warranty and 5-year Ryze warranty.\n- **Irrigation**: 2-year warranty.\n\nRYZE STANDARD: Only quote the warranties above. Never invent warranty, financing or scheduling terms.";
/** Confirmed sales policies (David 2026-12-06), as written in the sales curricula. */
export const RYZE_SALES_POLICIES = "- Representatives may approve up to **7%** total discount. Above 7% needs **MOD** approval, with a maximum total discount of **15%**, calculated on the original investment and never stacked.\n- Every appointment the representative can't independently close requires a **MOD call before leaving**.\n- **Never leave physical product samples** with customers.\n- After discovery, the walkthrough and measurements, design for about **15–20 minutes** while the customers go back inside, then present inside at the table.\n- After a successful sale, complete the contract procedures and the **Post-Close Questions**.\n\nRYZE STANDARD: Tell the company story accurately: Ryze started as a wholesale artificial turf company.";
const q = (question: string, choices: string[], answer: number, explain?: string) => ({ q: question, choices, answer, explain });


// ───────────────────────── 1. Company Culture and Onboarding ─────────────────────────
const culture: SeedCourse[] = [{
  key: "welcome", title: "Welcome to Ryze Outdoor Creations", emoji: "👋", audience: "everyone", status: "published",
  summary: "Who we are, who does what, and your first days on the team.",
  assign: { roles: ["sales_rep", "sales_manager", "setter", "office", "production_manager", "events_manager", "event_staff", "marketing_manager"], dueDays: 7 },
  modules: [{
    title: "Who we are",
    lessons: [
      { title: "About Ryze", emoji: "🏜️", summary: "What we build, our history, our core values and how to reach the office.", approval: "approved", minutes: 4, steps: [
        { title: "What we do", body: "Ryze Outdoor Creations designs and installs outdoor living projects in Arizona: **artificial turf and putting greens, pavers and travertine, block and seat walls, aluminum pergolas, BBQ islands and fire pits**, plus gravel, demo, irrigation, drainage and outdoor lighting." },
        { title: "The office", body: "**190 E Corporate Pl, Suite 4, Chandler, AZ 85225**\n**(480) 431-6497**\nArizona ROC license **#343847**. This is printed on every quote and contract." },
        { title: "Our story", body: RYZE_HISTORY },
        { title: "Core values", body: `${RYZE_VALUES.map((v) => `- **${v}**`).join("\n")}\n\n**${RYZE_TAGLINE}**` },
        { title: "What Ryze stands behind", body: RYZE_WARRANTIES },
      ], quiz: { questions: [
        q("How did Ryze get its start?", ["As a wholesale artificial turf company selling turf to homeowners and contractors", "As a landscaping maintenance company", "As a pool builder", "As a general contractor"], 0, "Ryze originally started as a wholesale artificial turf company. The installation division was created to stand behind the installation, and the company grew into Ryze Outdoor Creations."),
        q("What is the Ryze tagline?", [RYZE_TAGLINE, "Built to last forever.", "The lowest price in Arizona.", "Turf done fast."], 0),
      ] } },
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
      { title: "Your first days", emoji: "🗓️", summary: "Logins, paperwork, training and ride-alongs.", approval: "approved", minutes: 3, steps: [
        { title: "Your login", body: "An Owner or Admin adds you in RyzeOS and you get a **temporary password**. On the first sign-in you add your photo and a short bio (customers see them in the \"Meet your rep\" message)." },
        { title: "Paperwork", body: "New Sales Reps **e-sign their onboarding paperwork** in RyzeOS before the app opens (SSN or EIN)." },
        { title: "Training", body: "RyzeOS opens a **hands-on walkthrough** for your role the first time. Then work through your assigned courses here in Ryze Academy: they show on the Academy home under **Assigned to you**, with due dates." },
        { title: "Ride-alongs", body: "New reps can shadow another rep's appointment (the rep adds you as a shadow on the appointment)." },
      ] },
      { title: "Company policies", emoji: "📋", summary: "Time off, and the sales policies every rep follows.", approval: "approved", minutes: 2, steps: [
        { title: "Time off", body: "Request time off on the **Calendar** (+ › Time off). It blocks your open slots so no appointments are booked." },
        { title: "Sales policies", body: RYZE_SALES_POLICIES },
      ] },
    ],
  }],
}];

// Product Knowledge, Installation, the old Sales Process and old Advanced Sales seed courses were removed in the
// 2026-12-07 content audit: David's curricula replaced them (src/lib/academy-curriculum/*, loaded by their own loaders),
// so a new or reset database can never bring the obsolete lessons back.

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
    ],
  }],
}];

export const SEED_CATEGORIES: SeedCategory[] = [
  { slug: "culture", name: "Company Culture and Onboarding", emoji: "🌅", color: "#7c3aed", description: "Who we are, how we work, and your first days at Ryze.", courses: culture },
  { slug: "products", name: "Product Knowledge", emoji: "🧱", color: "#0891b2", description: "Everything Ryze sells: options, colors, specs and warranties.", courses: [] },
  { slug: "installs", name: "Installation and Service Standards", emoji: "🛠️", color: "#ea580c", description: "How every install is done the Ryze way, and how we handle service.", courses: [] },
  { slug: "sales", name: "The Ryze Sales Process", emoji: "🤝", color: "#16a34a", description: "From booked appointment to signed contract, deposit and install date.", courses: [] },
  { slug: "advanced-sales", name: "Advanced Sales Mastery", emoji: "🏆", color: "#db2777", description: "Objections, negotiation, closing, and practice with an AI homeowner.", courses: [] },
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
