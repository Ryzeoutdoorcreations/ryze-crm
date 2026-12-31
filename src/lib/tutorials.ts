/**
 * Guided training (David, 2026-12-03): on their first sign-in (after onboarding paperwork) each person gets a short
 * walkthrough for their role. It runs on the real screens: a spotlight shows the one button to tap, and the next step
 * only comes once they tap it, fill it in or land on the right page. Practice customers are test customers, so nothing
 * reaches real pipelines, reports or customers. Shared by the server (which builds the steps) and the coach on screen.
 */
import { can, type PermissionMap } from "./permissions";

export type TourKey = "sales" | "setter" | "ambassador" | "basics" | "practice";

export type TourStep = {
  title: string;
  body: string;
  /** What to spotlight: a CSS selector, or "nav:/path" for that screen's button in the bottom bar or the More menu. */
  target?: string;
  /** The page this step happens on (a regex tested against the path). Elsewhere the card offers "Take me there". */
  on?: string;
  /** Where "Take me there" goes. "practice:customer" is the practice customer's page. A ?practice=1 link also switches the page into practice mode. */
  href?: string;
  /**
   * How the step moves on: "next" (they tap Next), "tap" (they tap the spotlighted thing), "url" (the page they land on
   * matches `until`), "value" (Next unlocks once the `watch` field has something in it) or "seen" (moves on once
   * something matching the CSS selector in `until` shows up on screen, e.g. the drawing has a pergola on it).
   */
  advance: "next" | "tap" | "url" | "value" | "seen";
  until?: string;
  watch?: string;
  /**
   * Hands-on steps (the practice run): the screen isn't dimmed, so they can use the whole page (draw, build in 3D),
   * and the card sits small at the top and can be tucked away.
   */
  free?: boolean;
};

export type Tour = { key: TourKey; name: string; minutes: number; blurb: string; steps: TourStep[] };

/** One line on what each screen is for, used by the screen-by-screen tour and the nav steps. */
export const NAV_HELP: Record<string, string> = {
  "/": "Home: today's appointments and to-dos, and a button for every screen you use.",
  "/messages": "Team messages: channels and direct messages with the rest of Ryze.",
  "/texts": "Customer texts: text customers from RyzeOS.",
  "/assistant": "Onyx, your AI assistant. Ask it anything about RyzeOS or your customers.",
  "/dashboard": "Company numbers at a glance.",
  "/new-leads": "Lead pipeline: every lead by stage, from New to Confirmed.",
  "/leads": "Book New Lead: add someone you're talking to and book their appointment.",
  "/design": "Ryze Design Tool: 3D pergola and BBQ island designers and site drawings.",
  "/schedule": "Calendar: appointments, tasks, events and time off by day, week, list or map.",
  "/calendar": "Assign Sales Appointment: confirm appointments and pick the rep for each one.",
  "/pipeline": "Sales pipeline: your deals by stage. They move on their own as you book, quote and sign.",
  "/leaderboard": "Leaderboard: sales, close rate and revenue for the team.",
  "/reports": "Reports: the numbers your role can see.",
  "/projects": "Projects: every job that's sold and being built.",
  "/production": "Production pipeline: jobs by stage from sold to finished.",
  "/jobs": "Jobs: every job, its money and its crew.",
  "/pergolas": "Pergola installs: site visits, install dates and the pergola work order.",
  "/service": "Service calls: warranty checks and service visits.",
  "/events": "Events: the events you're working, clocking in and your hours.",
  "/meetings": "Video meetings: schedule or start a team video call, read transcripts and send out Onyx's action items.",
  "/slots": "Open slots: how many appointments each time can still take.",
  "/purchase-orders": "Purchase orders to vendors.",
  "/bills": "Vendor bills to check and approve.",
  "/gallery": "Gallery: photos of finished jobs to show customers.",
  "/social": "Social: plan and schedule Instagram posts.",
  "/customers": "Customers: search anyone and open their page.",
  "/quotes": "Quotes: every quote and where it stands.",
  "/contracts": "Contracts: signed and waiting.",
  "/change-orders": "Change orders: add-ons to a sold job.",
  "/invoices": "Invoices and payments.",
  "/payouts": "Commissions and sub pay.",
  "/my-commissions": "My commissions: what you've earned and when it pays.",
  "/crew": "My jobs: your jobs with the address and work order. Tap Calendar to see them by day, week or month.",
  "/settings": "Settings: users, roles, prices and how RyzeOS works.",
  "/academy": "Ryze Academy: courses on our products, installs, sales and RyzeOS, plus this walkthrough to replay any time.",
};

const PRACTICE_NOTE = "Anything you make in training is a practice customer. It never reaches a real customer, the pipelines or the reports, and it's removed when you finish.";

const leadFormSteps = (page: "leads" | "event"): TourStep[] => {
  const on = page === "leads" ? "^/leads$" : "^/leads/event$";
  const href = page === "leads" ? "/leads?practice=1" : "/leads/event?practice=1";
  const done = page === "leads" ? "[?&]added=" : "[?&]saved=";
  return [
    { title: "A practice customer", on, href, target: '[data-tour="lead-form"] input[name="firstName"]', advance: "next",
      body: "We filled in a practice customer. On a real lead you type their name, phone, email and address here." },
    ...(page === "leads" ? [{ title: "Where the lead came from", on, href, target: '[data-tour="lead-form"] select[name="source"]', watch: '[data-tour="lead-form"] select[name="source"]', advance: "value" as const,
      body: "Pick where they heard about us (Meta, Google, an event, a referral…). That's how we know which ads work. Pick any one now." }] : []),
    { title: "Book the appointment", on, href, target: '[data-tour="book-now"]', watch: '[data-tour="book-now"] select[name="apptTime"]', advance: "value",
      body: "Book it while you have them: tap an open slot, or pick a date and time. Leave the rep on \"No rep yet\". Reps are assigned the night before. Pick any time now." },
    { title: page === "leads" ? "Save it" : "Save and next", on, href, target: '[data-tour="add-lead"]', advance: "url", until: done,
      body: page === "leads" ? "Tap Add lead." : "Tap Save and next. The form clears for the next person at the booth." },
    { title: "Saved", on, target: '[data-tour="lead-added"]', advance: "next",
      body: "That's it: the lead is in RyzeOS with its appointment, and the customer gets their confirmation (practice customers get nothing)." },
  ];
};

const TOURS: Record<TourKey, Omit<Tour, "steps"> & { steps: (o: { first: string }) => TourStep[] }> = {
  sales: { key: "sales", name: "Sales Rep training", minutes: 4, blurb: "Open an appointment, start a quote, use the 3D designer, and find your deals and commissions.",
    steps: ({ first }) => [
      { title: `Welcome, ${first}!`, advance: "next",
        body: `This walkthrough shows you how a sales appointment works in RyzeOS, on the real screens. Tap the highlighted button each time to move on. We booked you a practice appointment for today. ${PRACTICE_NOTE}` },
      { title: "Your appointments", on: "^/$", href: "/", target: '[data-tour="practice-appt"]', advance: "tap",
        body: "Home shows your appointments for today. Tap the practice appointment to open the customer." },
      { title: "The customer's page", on: "^/customers/[^/]+$", href: "practice:customer", target: "main h1", advance: "next",
        body: "Everything about the customer: address, call and text buttons, appointments, quotes and history. Call buttons use your own phone." },
      { title: "Start a quote", on: "^/customers/[^/]+$", href: "practice:customer", target: '[data-tour="new-quote"]', advance: "url", until: "^/quotes/[^/?]+(\\?|$)",
        body: "Type a project title, like \"Backyard turf\", and tap Create quote." },
      { title: "Add what they're buying", on: "^/quotes/[^/]+$", target: '[data-tour="add-item"]', advance: "next",
        body: "Pick products from the price book and type the quantity. The customer sees quantities, not line prices. Your max discount plus GoodLeap fees is 15%." },
      { title: "The 3D pergola designer", on: "^/quotes/[^/]+$", target: '[data-tour="pergola-designer"]', advance: "url", until: "^/quotes/[^/]+/pergola",
        body: "Selling a pergola? Build it in 3D with the customer. Tap the 3D pergola designer." },
      { title: "Design it with them", on: "^/quotes/[^/]+/pergola", advance: "next",
        body: "Size it, move posts, pick the roof, colors, fan and lights. The design prices itself into the quote, and its checklist has to be done before the quote can go out." },
      { title: "Your deals", target: "nav:/pipeline", advance: "tap", body: NAV_HELP["/pipeline"] },
      { title: "Your calendar", target: "nav:/schedule", advance: "tap", body: `${NAV_HELP["/schedule"]} Tap + to add a task or block time off.` },
      { title: "Your commissions", target: "nav:/my-commissions", advance: "tap", body: "My commissions: what each job pays you once it's done and the money is in, plus your closing ratio and any month-end true-up." },
      { title: "You're ready 🎉", advance: "next",
        body: "When you're back from an appointment, the quote, contract and deposit all happen from the customer's page. Replay this any time from More › Ryze Academy." },
    ] },
  setter: { key: "setter", name: "Booking leads", minutes: 3, blurb: "Book a new lead with an appointment and work the Lead pipeline.",
    steps: ({ first }) => [
      { title: `Welcome, ${first}!`, advance: "next",
        body: `This walkthrough has you book a lead and an appointment on the real screens. Tap the highlighted button each time to move on. ${PRACTICE_NOTE}` },
      { title: "Book New Lead", target: "nav:/leads", advance: "tap", body: "When someone's on the phone, this is where you add them. Tap Book New Lead." },
      ...leadFormSteps("leads"),
      { title: "The Lead pipeline", target: "nav:/new-leads", advance: "tap",
        body: "Leads from the website, ads and events land here: New, Attempting, Follow up, Booked, Confirmed. Tap Lead pipeline." },
      { title: "Working a lead", on: "^/new-leads", href: "/new-leads", advance: "next",
        body: "Tap a lead to call or text and log what happened, or drag it to the next column. Once the office confirms an appointment, the deal moves to the Sales pipeline for a rep." },
      { title: "Open slots", target: "nav:/slots", advance: "tap", body: `${NAV_HELP["/slots"]} Book into the times that still have room.` },
      { title: "You're ready 🎉", advance: "next", body: "Replay this any time from More › Ryze Academy." },
    ] },
  ambassador: { key: "ambassador", name: "Events team training", minutes: 3, blurb: "Your events, signing up a customer at the booth with an appointment, and your hours.",
    steps: ({ first }) => [
      { title: `Welcome, ${first}!`, advance: "next",
        body: `This walkthrough shows you how to work an event in RyzeOS, on the real screens. Tap the highlighted button each time to move on. ${PRACTICE_NOTE}` },
      { title: "Your events", target: "nav:/events", advance: "tap", body: "Events shows the events you're working. Tap Events." },
      { title: "Clock in at the booth", on: "^/events$", href: "/events", advance: "next",
        body: "When you get to the event, open it and clock in. If you leave the event, RyzeOS clocks you out on its own." },
      { title: "Sign up a customer", on: "^/events$", href: "/events", target: '[data-tour="event-signup"]', advance: "tap",
        body: "When someone at the booth is interested, tap Sign up a customer." },
      ...leadFormSteps("event"),
      { title: "Back to Events", target: "nav:/events", advance: "tap", body: "Tap Events." },
      { title: "Your hours and pay", on: "^/events", href: "/events", target: '[data-tour="my-hours"]', advance: "tap",
        body: "My hours shows your hours, miles and bonuses: $40 when your lead's appointment runs and $100 when it sells. Tap My hours." },
      { title: "You're ready 🎉", advance: "next", body: "Replay this any time from More › Ryze Academy." },
    ] },
  practice: { key: "practice", name: "Full sales practice run", minutes: 20,
    blurb: "A whole sale from start to finish on a practice customer: site drawing, pergola, outdoor kitchen and fire pit, quote, proposal, contract, deposit and install date.",
    steps: ({ first }) => practiceSteps(first) },
  basics: { key: "basics", name: "Your screens", minutes: 2, blurb: "A quick tour of the screens your role uses.",
    steps: () => [] },
};

/**
 * "Train now" (David, 2026-12-05): the rep does a whole sale on the real screens with a practice customer made for them.
 * Nothing real happens: practice (test) customers are never charged, texted, emailed, sent to GoodLeap, QuickBooks or
 * the CFO export, never alert a manager, and never show in pipelines, reports, commissions or the leaderboard.
 * Everything made for them is deleted when the run ends (src/lib/tutorial-runs.ts).
 */
const DRAWING = "^/drawings/(?!new)[^/?]+(\\?|$)";
const QUOTE = "^/quotes/[^/]+$";
function practiceSteps(first: string): TourStep[] {
  return [
    { title: `Let's make a sale, ${first}!`, advance: "next",
      body: "You'll do a whole sale on the real screens: draw the yard, build a pergola, an outdoor kitchen and a fire pit, make the quote, present it, sign the contract, take the deposit and book the install. We made you a practice customer for it. No card is charged, nobody gets a text or email, and the practice customer is deleted when you finish." },
    { title: "Your practice customer", on: "^/customers/[^/]+$", href: "practice:customer", target: "main h1", advance: "next",
      body: "This is the customer's page, like you'd open from your appointment. Their address, call and text buttons, appointments, drawings and quotes all live here." },
    { title: "Start the site drawing", on: "^/customers/[^/]+$", href: "practice:customer", target: '[data-tour="new-drawing"]', advance: "url", until: "^/drawings/new",
      body: "Every sale starts with the yard. Tap to start a site drawing." },
    { title: "Name it", on: "^/drawings/new", target: '[data-tour="start-drawing"]', advance: "url", until: DRAWING, href: "practice:customer",
      body: "\"Backyard\" is fine. Tap Start drawing." },
    { title: "Draw the turf", on: DRAWING, href: "practice:customer", free: true, advance: "seen", until: '[data-tour="drawing"][data-priced="1"]',
      body: "Tap Draw › Rectangle and drag a box for the yard with your finger or Apple Pencil. Lengths snap to whole feet. Then, with the box picked, tap Products and choose a turf to fill it. This moves on once something on the drawing has a price." },
    { title: "Add a pergola", on: DRAWING, href: "practice:customer", target: '[data-tour="rail-b-pergola"]', advance: "tap",
      body: "Pergolas, kitchens and fire pits are built right inside the drawing. Tap Pergola." },
    { title: "Build the pergola", on: DRAWING, href: "practice:customer", free: true, advance: "seen", until: '[data-tour="drawing"][data-pergola="1"]',
      body: "Set the size and the roof (lattice or solid), pick the colors, then the fan and lights. Finish all of its checklist (the quote can't be presented until it's done), then tap Save & put on the drawing. This moves on once the pergola is on the drawing with its checklist done." },
    { title: "Add an outdoor kitchen", on: DRAWING, href: "practice:customer", target: '[data-tour="rail-b-kitchen"]', advance: "tap",
      body: "Now the BBQ island. Tap Kitchen." },
    { title: "Build the island", on: DRAWING, href: "practice:customer", free: true, advance: "seen", until: '[data-tour="drawing"][data-island="1"]',
      body: "Set the length (straight or L), stucco or stacked stone, the countertop and stucco colors, then add a grill (and pick propane or natural gas) and doors. Finish its checklist, then tap Save & put on the drawing." },
    { title: "Add a fire pit", on: DRAWING, href: "practice:customer", target: '[data-tour="rail-b-firepit"]', advance: "tap",
      body: "Tap Fire pit." },
    { title: "Build the fire pit", on: DRAWING, href: "practice:customer", free: true, advance: "seen", until: '[data-tour="drawing"][data-firepit="1"]',
      body: "A fire pit is added next to the island. Tap 🔥 Fire pit under What's in the yard, pick square or rectangle and its size (up to 20\" tall), wood or gas, and finish the checklist. Then tap Save & put on the drawing." },
    { title: "Put it all in place", on: DRAWING, href: "practice:customer", free: true, advance: "next",
      body: "Drag the pergola, kitchen and fire pit to where they go. Tap 3D View to show the customer their yard, then come back. Tap Next when it looks right." },
    { title: "Open the quote", on: DRAWING, href: "practice:customer", target: '[data-tour="drawing-quote"]', advance: "tap",
      body: "Tap the $ Quote button to see what the drawing comes to. The button itself never shows a price, so the customer can watch you draw." },
    { title: "Make the quote", on: DRAWING, href: "practice:customer", target: '[data-tour="make-quote"]', advance: "url", until: "^/quotes/[^/?]+",
      body: "Every line from the drawing and the 3D builders goes onto the quote, with the pictures. Tap Make quote." },
    { title: "Your quote", on: QUOTE, href: "practice:customer", target: "main h1", advance: "next",
      body: "Everything from the drawing is on the quote, priced from the price book, with the drawing and 3D pictures. Scroll down to add anything else. The customer sees quantities, not line prices." },
    { title: "Discounts", on: QUOTE, href: "practice:customer", target: '[data-tour="discount"]', advance: "next",
      body: "Your max discount plus GoodLeap fees is 15%. Over your limit, a manager has to approve it before you can present (in practice it's approved on its own)." },
    // A pergola or kitchen checklist left open blocks Present: send them back to finish it (skips itself when all done).
    { title: "Finish the 3D designs", on: "^/quotes/[^/]+(/pergola|/bbq)?$", href: "practice:customer", target: '[data-tour="design-todo"]', free: true,
      advance: "seen", until: '[data-tour="present"][data-ready="1"]',
      body: "A quote can't be presented until every 3D design checklist is done. Tap Open 3D designer (or Open 3D builder) on the yellow card, finish what's still needed, then tap Back to the quote. This moves on once everything is checked." },
    { title: "Present it", on: QUOTE, href: "practice:customer", target: '[data-tour="present"]', advance: "url", until: "^/q/",
      body: "In the home, you present on your iPad. Tap Present." },
    { title: "The slides", on: "^/q/[^/]+/deck", free: true, advance: "url", until: "^/q/[^/?]+(\\?|$)",
      body: "Ryze's slides play first. Walk them through, then tap See your proposal." },
    { title: "The proposal", on: "^/q/[^/]+$", free: true, advance: "url", until: "^/c/",
      body: "This is what the customer sees: the drawing, the 3D pergola and kitchen, what's included and the price. Hand them the iPad: they pick their colors, type their name, sign and tap to approve. That one signature also signs the contract. (Practice: sign it yourself.)" },
    { title: "How they'll pay", on: "^/c/", target: '[data-tour="pay-choice"]', advance: "seen", until: '[data-tour="record-deposit"], [data-tour="install-date"]',
      body: "Card or check is a 50% deposit; GoodLeap financing is 10% down. For practice, tap Pay with a deposit. (Nothing ever goes to GoodLeap from a practice customer.)" },
    { title: "Take the deposit", on: "^/c/", target: '[data-tour="record-deposit"]', advance: "seen", until: '[data-tour="install-date"]',
      body: "On a real deal the customer pays on the secure card page right here, or you record their check. No card is ever charged in practice: tap Record deposit and continue." },
    { title: "Book the install", on: "^/c/", target: '[data-tour="install-date"]', advance: "seen", until: '[data-tour="installed"]',
      body: "Pick the install day together and tap Book install. That wins the deal and puts the project in production. Real installs need the job site photos first; practice skips them." },
    { title: "You sold it! 🎉", on: "^/c/", advance: "next",
      body: "That's a whole sale, start to finish. On a real one, the customer now gets their welcome text and email, and the sale posts in #show-me-the-money. Tap Finish to delete the practice customer. Run it again any time from More › Ryze Academy." },
  ];
}

/** Which walkthrough a role gets. Anyone whose role can't do a walkthrough's steps gets the screen-by-screen tour. */
export function tourFor(roleKey: string, perms: PermissionMap): TourKey {
  const sales = can(perms, "quotes", "create") && can(perms, "scheduling");
  const setter = can(perms, "leads", "create") && can(perms, "leads") && can(perms, "scheduling", "create");
  const ambassador = can(perms, "events") && can(perms, "leads", "create");
  if ((roleKey === "sales_rep" || roleKey === "sales_manager") && sales) return "sales";
  if ((roleKey === "setter" || roleKey === "office") && setter) return "setter";
  if ((roleKey === "event_staff" || roleKey === "events_manager") && ambassador) return "ambassador";
  return "basics";
}

export const TOUR_KEYS: TourKey[] = ["sales", "setter", "ambassador", "basics", "practice"];
export const tourInfo = (key: string) => TOURS[(TOUR_KEYS as string[]).includes(key) ? (key as TourKey) : "basics"];

/**
 * The steps for this person: nav steps for screens they can't open are left out, and every walkthrough ends with a
 * quick look at the rest of their screens and where to replay it.
 */
export function buildTour(key: TourKey, o: { first: string; items: { href: string; label: string }[]; tabs: string[]; settings?: boolean }): Tour {
  const t = TOURS[key];
  const has = (href: string) => o.items.some((i) => i.href === href);
  const label = (href: string) => o.items.find((i) => i.href === href)?.label ?? href;
  let steps = t.steps({ first: o.first }).filter((s) => !s.target?.startsWith("nav:") || has(s.target.slice(4)));
  // The practice run ends on its own last step: no tour of the nav afterwards.
  if (key === "practice") return { key, name: t.name, minutes: t.minutes, blurb: t.blurb, steps };
  if (key === "basics") {
    const shown = o.tabs.filter((h) => h !== "/").slice(0, 4);
    steps = [
      { title: `Welcome, ${o.first}!`, advance: "next", body: "Here's a quick tour of the screens you'll use in RyzeOS. Tap the highlighted button each time to move on." },
      ...shown.map((h): TourStep => ({ title: label(h), target: `nav:${h}`, advance: "tap", body: `${NAV_HELP[h] ?? ""} Tap ${label(h)}.` })),
      ...(has("/assistant") ? [{ title: "Ask Onyx", target: '[data-tour-nav="/assistant"]', advance: "next" as const, body: "Stuck? Tap the Onyx circle and ask, like \"how do I book time off?\" It only sees what your role can see." }] : []),
    ];
  }
  const done: TourStep = key === "basics" ? { title: "You're ready 🎉", advance: "next", body: "That's the tour. Replay it any time from More › Ryze Academy." } : steps.pop()!;
  const extra: TourStep[] = [
    { title: "Everything else", target: '[data-tour-nav="more"]', advance: "tap", body: "More has every other screen you can open, your account and sign out. Tap More." },
    { title: "Ryze Academy", target: '[data-tour-nav="/academy"]', advance: "next", body: "Ryze Academy lives here: your assigned courses on our products, installs and sales, and this walkthrough to run again any time." },
    ...(o.settings ? [{ title: "Your team's training", target: '[data-tour-nav="/settings"]', advance: "next" as const,
      body: "Settings › Training shows who has finished their training, and lets you assign it again." }] : []),
  ];
  return { key, name: t.name, minutes: t.minutes, blurb: t.blurb, steps: [...steps, ...extra, done] };
}
