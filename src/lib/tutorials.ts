/**
 * Guided training (David, 2026-12-03): on their first sign-in (after onboarding paperwork) each person gets a short
 * walkthrough for their role. It runs on the real screens: a spotlight shows the one button to tap, and the next step
 * only comes once they tap it, fill it in or land on the right page. Practice customers are test customers, so nothing
 * reaches real pipelines, reports or customers. Shared by the server (which builds the steps) and the coach on screen.
 */
import { can, type PermissionMap } from "./permissions";

export type TourKey = "sales" | "setter" | "ambassador" | "basics";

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
   * matches `until`) or "value" (Next unlocks once the `watch` field has something in it).
   */
  advance: "next" | "tap" | "url" | "value";
  until?: string;
  watch?: string;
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
  "/crew": "My jobs: your jobs with the address and work order.",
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
      { title: "Your commissions", target: "nav:/my-commissions", advance: "tap", body: "My commissions: 10% of the contract, paid once the job is done and the money is in." },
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
  basics: { key: "basics", name: "Your screens", minutes: 2, blurb: "A quick tour of the screens your role uses.",
    steps: () => [] },
};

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

export const TOUR_KEYS: TourKey[] = ["sales", "setter", "ambassador", "basics"];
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
