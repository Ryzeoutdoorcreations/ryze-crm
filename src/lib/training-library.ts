/**
 * Training library (David, 2026-12-05): step-by-step lessons by role, with real screenshots of RyzeOS, on More › Training.
 * Sales Reps first (launch 2026-12-09), then the Events team and Office & Admin. The guided walkthroughs in
 * src/lib/tutorials.ts stay as the hands-on version; these lessons are the read-and-look reference people come back to.
 *
 * Screenshots live in public/training/<name>.jpg. Phone shots are 390 pt wide; iPad shots (the drawing tool, designers,
 * proposal and contract screens reps use on the iPad) are listed in WIDE so they show full width.
 * To add a lesson: add it to LESSONS in the order it should show, and drop its pictures in public/training/.
 * Written in plain words for the team, not for us: say what to tap, in the order they tap it.
 */

export type TrackKey = "sales" | "events" | "office";

export type Track = { key: TrackKey; name: string; emoji: string; blurb: string; roles: string[] };

export type LessonStep = {
  title: string;
  /** Plain text. **bold** works. Blank lines start a new paragraph. */
  body: string;
  /** Picture name in public/training (no .jpg) */
  shot?: string;
};

export type Lesson = {
  slug: string;
  track: TrackKey;
  title: string;
  emoji: string;
  minutes: number;
  /** One line under the title in the list */
  summary: string;
  /** Who this one is for when it's not the whole track ("Events Manager", "Owner & Admin") */
  who?: string;
  steps: LessonStep[];
  tips?: string[];
  /** "Try it" button: the screen this lesson is about */
  open?: { href: string; label: string };
};

export const TRACKS: Track[] = [
  { key: "sales", name: "Sales Reps", emoji: "💼", roles: ["sales_rep", "sales_manager"],
    blurb: "Everything from your morning alert to a signed contract, deposit and install date, in the order you use it." },
  { key: "events", name: "Events team", emoji: "🎪", roles: ["event_staff", "events_manager", "marketing_manager"],
    blurb: "Working an event: clocking in, signing up customers at the booth with an appointment, and your hours and bonuses." },
  { key: "office", name: "Office & Admin", emoji: "🗂️", roles: ["office", "setter", "general_manager", "owner", "production_manager"],
    blurb: "Booking leads, confirming appointments and assigning reps, payments, production, and running the team." },
];

/** Pictures taken on an iPad (landscape): shown full width. Everything else is a phone screenshot. */
export const WIDE = new Set(["drawing-tools", "drawing-rectangle", "drawing-fill", "drawing-quote", "pergola-designer", "bbq-builder",
  "proposal-top", "proposal-sign", "pay-choice", "deposit", "install-date"]);

export const LESSONS: Lesson[] = [
  // ───────────────────────── Sales Reps ─────────────────────────
  {
    slug: "your-day", track: "sales", title: "Start your day", emoji: "🌅", minutes: 2,
    summary: "Home, your alerts, and what RyzeOS needs from you today.",
    open: { href: "/", label: "Open Home" },
    steps: [
      { title: "First sign-in: your photo and bio", shot: "rep-profile",
        body: "The first time you sign in, RyzeOS asks for **your photo, title and a short bio** before it opens. Customers get them in the \"Meet your rep\" text and email before your appointment, so they know who's coming. Use a friendly, well-lit photo of your face, then tap **Save and continue**. You can change it any time: More › your name." },
      { title: "Home is your day", shot: "home",
        body: "Open RyzeOS and Home shows **Your appointments today**, in time order with the address. Tap one to open that customer.\n\nThe bottom bar is the same everywhere: **Home**, **Calendar**, **Onyx** (the circle in the middle), **Customers** and **More**." },
      { title: "Alerts on your phone",
        body: "You get a phone alert the moment the office assigns you an appointment, and again if one of yours moves to a new time. At **6:30 AM** you get one alert listing the whole day.\n\nAppointments are assigned the night before, so check your alerts in the evening too." },
      { title: "The bell", shot: "alerts",
        body: "Tap the 🔔 at the top for everything that happened on your deals: a quote approved, a discount approved, a new assignment. Tap one to jump to it." },
      { title: "Finish your check-ins",
        body: "After an appointment that didn't sign, Home shows **Finish your appointment check-ins**. Tap the customer and answer Sold or No sale. It takes 20 seconds (see the No-sale check-in lesson)." },
      { title: "Everything else is in More", shot: "more-menu",
        body: "Tap **More** for every other screen you can open: Sales pipeline, Ryze Design Tool, Quotes, Contracts, Change orders, My commissions, Leaderboard, Training and more. Light or dark mode and Sign out are at the bottom." },
    ],
  },
  {
    slug: "calendar", track: "sales", title: "Read your calendar", emoji: "📅", minutes: 3,
    summary: "Day, List and Map views, the week strip, and adding tasks or time off.",
    open: { href: "/schedule", label: "Open Calendar" },
    steps: [
      { title: "Day view", shot: "calendar-day",
        body: "Tap **Calendar**. Day view shows a column for you with **done/total** at the top (done = ran or no-show). Each card shows the customer, the time and the address.\n\nThe colored bar on the left of each card is its status: **violet** scheduled, **green** confirmed, **grey** ran, **amber** no-show. A dashed outline means you're shadowing someone else's appointment." },
      { title: "Change the day",
        body: "Tap a day in the week strip, or tap the month (\"December ⌄\") to jump further. Swipe the strip for the next week." },
      { title: "List view", shot: "calendar-list",
        body: "Tap **List** for the same appointments as a simple list, with the status and address on each one. Tap any card to open the customer." },
      { title: "Map view",
        body: "Tap **Map** to see the day's appointments as numbered pins in route order, so you can see how far apart they are." },
      { title: "Add a task or time off",
        body: "Tap the purple **+** and pick **Task**, **Event**, **Book time off**, or a **Sales appointment** for a customer who's already in RyzeOS.\n\nBook time off as early as you can: it takes you out of the open slots so nobody books you." },
    ],
    tips: ["The 🎚 button at the top right filters what you see.", "On the iPad you also get Week and Month views."],
  },
  {
    slug: "pipeline", track: "sales", title: "Your sales pipeline", emoji: "💼", minutes: 2,
    summary: "Where every deal stands, and why you rarely need to move them yourself.",
    open: { href: "/pipeline", label: "Open Sales pipeline" },
    steps: [
      { title: "One column per stage", shot: "pipeline",
        body: "More › **Sales pipeline** shows your deals by stage: Appointment Scheduled, Appointment Confirmed, Appointment Ran, Quote Presented, Follow-Up, Contract Pending, Financing Pending, Deposit Pending, Schedule Install, Rehash and Closed Won. Swipe sideways to see more columns.\n\nEach card shows the customer, the value and how many days it has sat in that stage." },
      { title: "Deals move themselves",
        body: "You don't drag cards around. Deals move as you work: marking the appointment Ran, presenting the quote, the customer signing, the deposit going in and picking the install date each move the deal to the next stage." },
      { title: "Rehash",
        body: "A deal sitting in **Quote Presented** or **Follow-Up** with no activity for 72 hours moves to **Rehash** on its own. That's your list of people to call back." },
      { title: "Call from the card",
        body: "Every card has a **Call** button (it uses your own phone) and a **Stage** picker if you ever do need to move one by hand. Tap the name to open the customer." },
    ],
  },
  {
    slug: "customer-page", track: "sales", title: "The customer page", emoji: "👤", minutes: 3,
    summary: "Call, text, directions, On my way, and the Create menu.",
    open: { href: "/customers", label: "Open Customers" },
    steps: [
      { title: "Everything about the customer", shot: "customer-top",
        body: "Tap an appointment on Home (or search in **Customers**). At the top: name, lead source, address, phone and email, then **Call**, **Text**, **Email** and **Directions**. Call uses your own phone.\n\nThe tabs below are **Overview**, **Texts**, **Notes**, **Photos** and **Details**." },
      { title: "The appointment card", shot: "appt-card",
        body: "The **Sales appointment** card shows the day, time, rep, address, the deal's stage and the setter's notes (gate codes, what they want).\n\nWhen you're done, tap **Ran** (or **No-show**). That moves the deal along and starts the check-in." },
      { title: "On my way", shot: "on-my-way",
        body: "On the day of the appointment, tap the blue **On my way** button and pick **15 min**, **30 min**, **45 min** or **1 hour**. The customer gets a message with your arrival time. It goes by email for now and by text once texting is connected." },
      { title: "The Create menu", shot: "create-menu",
        body: "Tap **+ Create** at the top for everything you make for this customer: **Quote**, **Site drawing**, **3D pergola**, **BBQ island or fire pit**, **Invoice**, **Appointment** or **Note**. Whatever you make is already linked to them." },
      { title: "Notes and photos",
        body: "Use **Notes** for anything the next person should know. Use **Photos** for yard photos: you'll need at least 3 job site photos before you can book the install." },
    ],
    tips: ["A customer can have more than one address. Pick the right one on the quote (Job address)."],
  },
  {
    slug: "qualifying", track: "sales", title: "Qualifying questions", emoji: "⭐", minutes: 2,
    summary: "Timeline, budget and decision makers, and what makes a lead Qualified.",
    steps: [
      { title: "The Qualifying card", shot: "qualifying",
        body: "On the customer page, open the **Debrief** tab, tap **Add qualifying** and fill in what you learn: **Timeline** (0-3 months, 3-6 months, longer), **Estimated budget**, **Can both decision makers be there?**, the project types, homeowner, and cash or financing. Tap **Save**.\n\nThe setter may have filled some in already. Fix anything that's changed." },
      { title: "⭐ Qualified",
        body: "A lead is **Qualified** when the timeline is 0-6 months, there's a budget, and both decision makers will be there. Qualified leads get a ⭐ badge so everyone knows which ones to prioritize." },
      { title: "Ask before you design",
        body: "Ask these early in the appointment. If both decision makers aren't there, that's the most common reason a sale doesn't close the same day." },
    ],
  },
  {
    slug: "site-drawing", track: "sales", title: "Draw the yard (site drawing)", emoji: "📐", minutes: 5,
    summary: "Draw areas on the grid, fill them with products, and turn the drawing into a quote.",
    open: { href: "/design", label: "Open Ryze Design Tool" },
    steps: [
      { title: "Start a drawing",
        body: "On the customer page tap **+ Create › Site drawing** (or the Site drawings card › **New**). Name it, like \"Backyard\", and tap **Start drawing**. Use the iPad: you can draw with your finger or an Apple Pencil." },
      { title: "The tools", shot: "drawing-tools",
        body: "The grid is in feet. The tools are on the right: **Products**, **Multi-Select**, **Draw**, **Wall**, **Fill**, **Measure** and **Annotate**. Tap **Draw** for Continuous Lines, Freehand Forms, Rectangle, Symbols or **Measure with Moasure app**.\n\nTap **Grid ⌄** at the top left to switch to the satellite view of the address instead." },
      { title: "Draw the outline", shot: "drawing-rectangle",
        body: "Pick **Rectangle** and drag from one corner to the opposite corner, or use **Continuous Lines** and draw the shape in one stroke: a corner is made wherever you turn. Lines snap to whole feet and straight angles, and the lengths show as you draw.\n\nTap a length to type the exact number. The tool stays on, so you can keep drawing." },
      { title: "Fill it with a product", shot: "drawing-fill",
        body: "Tap **Products**, tap the product (a turf, a paver, gravel…), then tap inside the area. It fills with that product and tells you the square feet.\n\nTurf always draws in **15 ft wide rolls** so the quote charges full rolls, the way we buy it." },
      { title: "Make the quote", shot: "drawing-quote",
        body: "The purple **Quote** button at the top never shows a price, so the customer can watch you draw. Tap it to see every line and the total, pick **A new quote** (or one of their open quotes) and tap **Make quote**.\n\nEvery drawing quote adds **Operations & Logistics** automatically, and the drawing's picture goes on the quote, the proposal and the crew's work order." },
      { title: "Show it in 3D",
        body: "Tap **3D View** to walk the customer around their yard, with their pergola or BBQ design placed in it." },
    ],
    tips: ["Undo and redo are at the top left.", "Already measured with Moasure? Draw › Measure with Moasure app brings the outline in.", "Pavers include a 10% overage on the quote."],
  },
  {
    slug: "pergola-designer", track: "sales", title: "3D pergola designer", emoji: "🏗️", minutes: 4,
    summary: "Design the pergola in 3D with the customer. It prices itself into the quote.",
    open: { href: "/design", label: "Open Ryze Design Tool" },
    steps: [
      { title: "Open it", shot: "design-hub",
        body: "From the customer page tap **+ Create › 3D pergola**, or on a quote tap **🏗️ 3D pergola designer**. No customer yet? Home › **Ryze Design Tool › Start a new pergola**, then **Link to a client** when you're done." },
      { title: "Design it with them", shot: "pergola-designer",
        body: "Set the **Size** (overall roof, edge to edge: width across the front, depth front to back) and the height to the bottom of the beam. Pick **Freestanding** or **Attached to house** (straight wall or an L corner), then the **Top style**: lattice or solid.\n\nDrag to turn it, pinch to zoom, or tap **Corner**, **Front**, **Underneath** or **Top**. Tap **Show client** for a full-screen view to hand them the iPad." },
      { title: "Colors, fan and lights", shot: "pergola-colors",
        body: "Pick the **Main post color**, **Rafter color**, and for solid tops the **Top cover color** and **Ceiling color**: Slate, Pewter, Ebony, Siennawood, Beachwood, Driftwood or White.\n\nAdd the standard 52\" fan and standard LED recessed lights and tap where each one goes. Fan and light wiring is inside the pergola only, not to the house." },
      { title: "Posts and privacy walls",
        body: "Drag posts along the beam, or add and remove them. A post has to stay at least 1 ft in from the beam ends. Privacy walls are 2x6 boards running left to right, post to post, measured from the top down." },
      { title: "The checklist",
        body: "The checklist at the top must be all green before the quote can be sent or presented. Then tap **Save & back to quote**. The pergola lines (roof, attached, posts, fan, lights, privacy walls, permit choice) are already on the quote, priced from the price book." },
    ],
    tips: ["Permit: the customer picks Accept (we get the permit, they pay the city's fees at cost) or Decline (they're responsible).", "The installer gets a to-scale plan made from your design automatically."],
  },
  {
    slug: "bbq-builder", track: "sales", title: "3D BBQ island & fire pit builder", emoji: "🍖", minutes: 4,
    summary: "Build islands and fire pits in 3D: shape, finishes, grill and doors.",
    open: { href: "/design", label: "Open Ryze Design Tool" },
    steps: [
      { title: "Open it",
        body: "From the customer page tap **+ Create › BBQ island or fire pit**, or on a quote tap **🍖 3D BBQ island builder** or **🔥 3D fire pit builder**." },
      { title: "Build the island", shot: "bbq-builder",
        body: "Islands are 3 ft deep and go up in 1 ft steps. Pick **Straight** or **L**, add **bar seating** along the back, and pick **stucco** or **stacked stone** for each side.\n\nUnder **What's in the yard** add a **Separate island** or a **Fire pit**." },
      { title: "Countertop and finishes",
        body: "Pick the countertop style and color (porcelain tile like Eclipse Night or Phoenix Sand), the stucco finish (smooth or textured) and color, and the stacked stone color. Each of the second and third islands can match island 1 or have its own colors." },
      { title: "Grill, doors and drawers",
        body: "Add the grill, doors, drawers and trash pull-out from the list, pick which side each goes on, and drag them into place. Pick propane or natural gas when there's a grill." },
      { title: "Fire pits",
        body: "Fire pits are built like the islands: square or rectangle, stucco or stone, with a countertop cap. Set the height up to 20\" max." },
      { title: "Finish the checklist",
        body: "Get the checklist to all green, then **Save & back to quote**. The design total is on the quote, and the crew gets a builder drawing with every cutout." },
    ],
  },
  {
    slug: "build-quote", track: "sales", title: "Build the quote", emoji: "📝", minutes: 4,
    summary: "Options, price book items, add-ons, discounts, GoodLeap plan and the sign-today offer.",
    open: { href: "/quotes", label: "Open Quotes" },
    steps: [
      { title: "Your quote", shot: "quote-top",
        body: "A quote made from a drawing or a designer already has its lines. You can also start one on the customer page: type a project title and tap **Create quote**.\n\nAt the top: **▶ Present** (show it on the iPad now) and **Send to customer** (email them the link). Designs show their checklist here until they're done." },
      { title: "Options",
        body: "Each tab is an option (Option A, Backyard…). Tap **+ New option** or **Duplicate** to give the customer a second choice, like turf only vs turf and pavers. They pick one on the proposal." },
      { title: "The lines", shot: "quote-line",
        body: "Each line has its quantity and price. The customer sees **quantities, not line prices**. Give two lines the same **Choice group** (like \"Turf type\") and the customer picks one; tick **Optional add-on** for extras they can add." },
      { title: "Add more items", shot: "quote-add",
        body: "Under **Add an item** pick from the price book, type the quantity and tap **Add item**. Something not in the price book? **Or add a custom item**." },
      { title: "Discount, GoodLeap plan and sign-today offer", shot: "quote-money",
        body: "**Discount**: type an amount or percent and tap **Apply**. Over 10% needs a manager's approval before you can send or present it.\n\n**GoodLeap plan**: if they're financing, pick the plan they'll likely take. Your discount plus GoodLeap's fee can't go over **15%**. Only Ryze sees this.\n\n**Sign-today offer**: an extra amount off if they sign before it ends. The proposal shows a countdown." },
      { title: "Yard photos",
        body: "Upload a yard photo at the bottom and it shows on the proposal next to the design as a before and after." },
    ],
  },
  {
    slug: "present", track: "sales", title: "Present the proposal", emoji: "▶️", minutes: 3,
    summary: "Walk the customer through their design and price on the iPad.",
    steps: [
      { title: "Tap ▶ Present",
        body: "On the quote tap **▶ Present**. The company presentation plays first, then the customer's proposal opens on the iPad." },
      { title: "Their proposal", shot: "proposal-top",
        body: "The proposal shows our company info, who presented it, their drawing, their 3D pergola or BBQ design (they can turn it around), each section, **What happens next**, and the project summary with quantities.\n\nThe bar at the top always shows the **Estimated price**, which updates as they pick options and add-ons." },
      { title: "Let them choose",
        body: "Let the customer tap between options, choice groups and add-ons. When they're ready, they tap **Approve & sign**. **Request changes** sends you their notes instead." },
      { title: "Not deciding today?",
        body: "Tap **Back to CRM** and use **Send to customer** on the quote. They get a link to the same proposal, and you'll see when they've opened it." },
    ],
  },
  {
    slug: "e-sign", track: "sales", title: "Sign the contract", emoji: "✍️", minutes: 2,
    summary: "Approve, sign and pick how they'll pay, all on one screen.",
    steps: [
      { title: "Approve & sign", shot: "proposal-sign",
        body: "After **Approve & sign** the customer types their full name, signs with their finger, can read the contract terms, ticks the box and taps **Approve & sign contract**. That signs the contract for the price shown." },
      { title: "How would you like to pay?", shot: "pay-choice",
        body: "Right after signing they pick **Pay with a deposit** (50% now, card or check) or **Finance with GoodLeap** (10% deposit now, GoodLeap covers the rest after the job is done). The amounts are worked out for them." },
      { title: "Steps across the top",
        body: "The bar at the top shows where you are: **Sign › Payment › Deposit › Install date**. Stay on this screen until the install date is booked." },
    ],
    tips: ["Wrong choice? Tap Change how you'll pay at the top of the next screen."],
  },
  {
    slug: "payments", track: "sales", title: "Take the deposit", emoji: "💳", minutes: 4,
    summary: "Card on our secure page, check, GoodLeap financing, and no-deposit approvals.",
    steps: [
      { title: "The deposit screen", shot: "deposit",
        body: "The deposit is **50%** for card or check, or **10%** when financing with GoodLeap. The screen shows the exact amount and the invoice it goes on. There's one invoice per job; the deposit is the first payment on it." },
      { title: "Card",
        body: "Tap **Pay deposit online** and hand the iPad to the customer. They type their card on our secure Tricera card page (the card number never touches RyzeOS). Any card fee shows before they pay.\n\nTheir card is saved on file automatically (a note by the Pay button tells them). Once it's approved, tap **Paid already? Refresh** and the screen moves on." },
      { title: "Check",
        body: "Set **Paid by** to **Check**, type the check number, check the amount, and tap **Record deposit and continue**. Checks are made out to **Ryze Outdoor Creations**." },
      { title: "GoodLeap financing",
        body: "After the 10% deposit, the GoodLeap step opens. Tap **Apply now on this iPad** or email the application to the customer: they apply on their phone and we never see their SSN or income. Once GoodLeap approves, the screen moves on by itself (or tap **GoodLeap approved it → continue**).\n\nIf GoodLeap says no, tap **GoodLeap didn't approve** to switch them to cash." },
      { title: "No deposit today?",
        body: "Open **No deposit today? Ask a manager**, type why (\"pays by check Monday\") and tap **Send for approval**. The deal waits until a manager approves." },
    ],
    tips: ["Commission is paid after the job is complete and the money is collected."],
  },
  {
    slug: "book-job", track: "sales", title: "Book the job (install date)", emoji: "🗓️", minutes: 2,
    summary: "Pick the install date with the customer to close the deal.",
    steps: [
      { title: "Pick the install date", shot: "install-date",
        body: "The last step is **Pick the install date**. Choose the day together and tap **Book install** to put the install on the calendar. The deal is already won (Closed Won) and in production as **Scheduled By Rep** from the moment the deposit came in. Customers can't pick it themselves." },
      { title: "Before you can book",
        body: "**Job site photos** have to be in first: tap **Take photos** and take at least 3 of the work areas.\n\n**The design comes over by itself.** The site drawing and any pergola or outdoor kitchen design on the signed quote show as **Design attached from the quote**, and the crew and project manager see them on the work order. Nothing to upload.\n\nOnly when the quote has no design (like an old Jobber job) does it ask for a **Design screenshot**: tap **Upload** and add a picture of the design." },
      { title: "What happens next",
        body: "The customer gets their welcome page, the project team calls within 2 days, and a 🎉 SOLD card posts in #show-me-the-money." },
    ],
  },
  {
    slug: "change-orders", track: "sales", title: "Change orders", emoji: "🧩", minutes: 2,
    summary: "When a customer adds onto a sold job.",
    open: { href: "/change-orders", label: "Open Change orders" },
    steps: [
      { title: "Start one", shot: "co-new",
        body: "On the customer page tap **+ Create › Change order** (it shows once they have a job). Pick the job it goes with, type a title like \"Add 2 more lights\", and tap **Next: add items**." },
      { title: "Add items and sign", shot: "co-items",
        body: "Add items from the price book and describe what's changing (the customer and crew see it). The total shows the job before and with the change.\n\nTap **Customer signs on this device**, or **Get a link to text them**." },
      { title: "After it's signed",
        body: "It's added to the job's invoice (no separate deposit, it's paid with the balance), the crew's work order, and your commission. The crew can't finish the job until the change order work is ticked off." },
    ],
  },
  {
    slug: "no-sale", track: "sales", title: "The no-sale check-in", emoji: "📋", minutes: 2,
    summary: "20 seconds after every appointment that didn't sign.",
    steps: [
      { title: "How did it go?", shot: "checkin",
        body: "After you mark an appointment **Ran**, the customer page (and Home) asks **How did it go?** Tap **✅ Sold** or **No sale**." },
      { title: "No sale", shot: "no-sale",
        body: "Answer: were both decision makers there, what was the objection (price, other quotes, spouse, timing, financing, think it over, HOA, other), is there a follow-up, the price you quoted, and **how likely it is to still close** (1-5). Tap **Save**.\n\nIf you have a draft quote for them, it shows here with its total. **Save and send quote** texts and emails it to the customer. Not ready? Tap **Don't send yet** and say why.\n\nA follow-up date becomes a task for you, so nothing falls through." },
      { title: "Why it matters",
        body: "These answers feed the Lead quality report, so we can see which leads and objections cost us sales and fix them." },
    ],
  },
  {
    slug: "change-rep", track: "sales", title: "When an appointment changes rep", emoji: "🔄", minutes: 1,
    summary: "Who moves appointments between reps, and how you'll know.",
    steps: [
      { title: "The office handles it", shot: "of-changerep",
        body: "If you can't make an appointment, tell the office. Owner, Admin, Sales Managers and Office Staff can tap **Change rep** on the appointment card and pick another rep." },
      { title: "You'll get an alert",
        body: "When an appointment is given to you, you get a phone alert right away, and the customer gets a \"Meet your rep\" message with your photo and bio." },
    ],
    tips: ["Update your photo or bio any time: tap More, then your name at the bottom."],
  },
  {
    slug: "messages", track: "sales", title: "Team messages", emoji: "💬", minutes: 2,
    summary: "Channels and DMs with the rest of Ryze.",
    open: { href: "/messages", label: "Open Messages" },
    steps: [
      { title: "Messages", shot: "messages",
        body: "Tap 💬 at the top. **Channels** are team-wide (like #general), **Direct messages** are one-on-one. **Catch up** shows what you missed and **Mentions** shows when someone typed @ and your name." },
      { title: "Start a conversation",
        body: "Tap **+** to message someone or start a channel. Type @ and a name to get someone's attention. Tap ☆ to star a conversation." },
      { title: "Turn on notifications",
        body: "If you see \"Notifications are blocked\", turn them on for RyzeOS in your phone's Settings › Notifications, so you get messages and appointment alerts." },
    ],
  },
  {
    slug: "onyx", track: "sales", title: "Ask Onyx (and talk to it)", emoji: "✨", minutes: 2,
    summary: "Your AI assistant: questions about your day, deals and how RyzeOS works.",
    open: { href: "/assistant", label: "Open Onyx" },
    steps: [
      { title: "Ask anything", shot: "onyx",
        body: "Tap the **Onyx** circle in the middle of the bottom bar. Type or tap a suggestion: \"What appointments do I have tomorrow?\", \"Which of my deals are stuck?\", \"How do I book time off?\"\n\nOnyx only sees what your login can see, and it can make mistakes, so check anything important." },
      { title: "Voice mode", shot: "voice-mode",
        body: "Tap the waveform button next to the box to talk hands-free. The orb listens, thinks and answers out loud in a sentence or two. Tap the mic to mute, or ✕ to go back. Great for the drive between appointments." },
      { title: "Your past chats",
        body: "Tap ☰ at the top left to open an earlier chat, or the pencil to start a new one." },
    ],
  },
  {
    slug: "offline", track: "sales", title: "No signal? Keep working", emoji: "📶", minutes: 1,
    summary: "What saves without signal and uploads later.",
    steps: [
      { title: "Saved for you", shot: "offline",
        body: "RyzeOS keeps a copy of today's and tomorrow's appointments, those customers, their notes, photos and drawings, and your calendar. With no signal you can still open them." },
      { title: "Saves while offline",
        body: "Notes, photos, drawings and appointment updates (like Ran) save with no signal and upload by themselves when you're back online. You'll see **Waiting to upload (N)** until they're in." },
      { title: "Needs signal",
        body: "Making quotes, On my way, texts and payments need a connection. Present and sign where there's signal, or use the customer's Wi-Fi." },
    ],
  },
  {
    slug: "commissions", track: "sales", title: "Commissions & leaderboard", emoji: "💰", minutes: 1,
    summary: "What you've earned and how you rank.",
    open: { href: "/my-commissions", label: "Open My commissions" },
    steps: [
      { title: "My commissions", shot: "commissions",
        body: "More › **My commissions**: each contract you sell pays you once the job is complete and the customer has paid in full. Your monthly closing ratio can raise your rate for every job sold that month; the difference is your **true-up**. Your project manager finalizes each one. **Coming up** is what's on the way." },
      { title: "Leaderboard", shot: "leaderboard",
        body: "More › **Leaderboard** ranks reps by revenue, with close rate (signed contracts ÷ appointments sat) and average sale, for this month, last month, the quarter, the year or all time." },
    ],
  },

  // ───────────────────────── Events team ─────────────────────────
  {
    slug: "events-start", track: "events", title: "Your events", emoji: "🎪", minutes: 2,
    summary: "Find the events you're working and what each one needs.",
    open: { href: "/events", label: "Open Events" },
    steps: [
      { title: "Home", shot: "ev-home",
        body: "Your Home has **Book New Lead**, **Events** and **Open slots**. The bottom bar has the same, plus Onyx in the middle." },
      { title: "Events", shot: "ev-list",
        body: "Tap **Events**. You see the events you're scheduled to work: **Today**, **Upcoming**, **Past**. Tap one for the address, hours and who's working it." },
      { title: "The event page", shot: "ev-event",
        body: "Each event has **Directions**, **Sign up** (for customers at the booth) and **Calendar**, plus who's working it with you." },
    ],
  },
  {
    slug: "clock-in", track: "events", title: "Clock in and out", emoji: "⏱️", minutes: 1,
    summary: "Your hours are tracked from the booth.",
    steps: [
      { title: "Clock in", shot: "ev-list",
        body: "When you get to the booth, open **Events** and tap the green **Clock in**. Your phone asks for your location: tap **Allow**, it checks that you're at the event." },
      { title: "Clocking out",
        body: "Clock out when you leave. If you walk more than about 1,000 ft from the booth with RyzeOS open, you're clocked out automatically, and after closing you get 15 minutes to break down the booth, then you're clocked out automatically. Your manager checks any flagged times." },
    ],
  },
  {
    slug: "event-signup", track: "events", title: "Sign up a customer at the booth", emoji: "📝", minutes: 3,
    summary: "Add the lead, ask the qualifying questions and book the appointment.",
    open: { href: "/leads/event", label: "Open Event sign-up" },
    steps: [
      { title: "Event sign-up", shot: "ev-signup",
        body: "Tap **Book New Lead** (or **Sign up** on the event). Today's event and your name are already picked, so the bonus goes to you. Type their name, phone, email and address." },
      { title: "Qualifying",
        body: "Ask the quick questions: **timeline**, **estimated budget**, **can both decision makers be there**, what they're interested in (turf, pavers, pergola, BBQ island…), homeowner, and cash or financing. Leads with a 0-6 month timeline, a budget and both decision makers are marked ⭐ Qualified." },
      { title: "Book the appointment", shot: "ev-book",
        body: "Under **Book appointment now**, tap an open slot (type their city to see times nearby), or pick a date and time. Leave the rep on **No rep yet**: reps are assigned the night before.\n\nTap **Save and next**. The form clears for the next person, and the customer gets their confirmation." },
    ],
  },
  {
    slug: "open-slots-events", track: "events", title: "Open slots", emoji: "🎯", minutes: 1,
    summary: "Which times still have room.",
    open: { href: "/slots", label: "Open slots" },
    steps: [
      { title: "Appointments we still need", shot: "ev-slots",
        body: "**Open slots** shows how many appointments we still need this week, and for each day which times are open (green) or full. Tap a time to book a lead straight into it. Book the times that still have room first." },
    ],
  },
  {
    slug: "my-hours", track: "events", title: "Your hours, miles and bonuses", emoji: "💵", minutes: 2,
    summary: "How your pay is worked out each pay period.",
    open: { href: "/events/me", label: "Open My hours" },
    steps: [
      { title: "My hours", shot: "ev-hours",
        body: "Events › **My hours** shows this pay period (every two weeks): hours, miles paid, appointments ran and sold, and total pay. Tap ‹ for earlier periods." },
      { title: "Bonuses",
        body: "For each lead you book: **$40** when the appointment runs, or **$100** when it sells. One or the other, never both: if a lead that already paid $40 sells later, you get the difference then." },
      { title: "Mileage",
        body: "Added for you: the drive from your home address (your events manager keeps it on file) to the event and back, minus 12 miles a day, at $0.655 a mile. Something look wrong? Ask your events manager." },
    ],
  },
  {
    slug: "events-manager", track: "events", title: "Run the events team", emoji: "📋", minutes: 3, who: "Events Manager",
    summary: "Schedule events and people, keep the directory, approve hours.",
    open: { href: "/events/calendar", label: "Open Events calendar" },
    steps: [
      { title: "Events calendar", shot: "em-calendar",
        body: "Events › **Calendar** shows every event by day with who's working it. Tap **+ Event** to add one: name, days, hours, venue and address, the main contact and the booth cost. Set **How often** to Weekly, Monthly or Pick days to add every date at once." },
      { title: "Directory", shot: "em-directory",
        body: "**Directory** has every event we've done or booked, with its contacts. For a repeat event tap **Schedule again**: everything is copied and you just pick the new days." },
      { title: "Brand ambassadors", shot: "em-team",
        body: "**Team** shows each brand ambassador's hours, miles, leads, ran and sold, and pay for the period. Tap a person to set their hourly rate or check flagged clock-ins. **+ Add a brand ambassador** gives someone a login." },
    ],
  },
  {
    slug: "events-tools", track: "events", title: "Messages and Onyx", emoji: "💬", minutes: 1,
    summary: "Stay in touch with the team and get quick answers.",
    steps: [
      { title: "Messages", shot: "messages",
        body: "Tap 💬 at the top for team channels and direct messages. Type @ and a name to get someone's attention." },
      { title: "Onyx", shot: "onyx",
        body: "Tap the Onyx circle and ask, like \"how do I sign up a customer?\" or \"what events am I working this week?\" Tap the waveform to talk to it instead of typing." },
    ],
  },

  // ───────────────────────── Office & Admin ─────────────────────────
  {
    slug: "office-home", track: "office", title: "Your screens", emoji: "🏠", minutes: 1,
    summary: "Where everything lives for the office.",
    steps: [
      { title: "Home", shot: "of-home",
        body: "Home has a tile for every screen you use: **Dashboard**, **Lead pipeline**, **Book New Lead**, **Ryze Design Tool**, **Calendar** and more. **More** at the bottom has the rest, including Settings if your role has it." },
    ],
  },
  {
    slug: "book-lead", track: "office", title: "Book a new lead", emoji: "➕", minutes: 2,
    summary: "Add a caller with their appointment while they're on the phone.",
    open: { href: "/leads", label: "Open Book New Lead" },
    steps: [
      { title: "The form", shot: "of-lead",
        body: "Tap **Book New Lead**. Type their name, phone, email and address, and pick the **Lead source** (it's required: that's how we know which ads work). Fill in the qualifying questions as you talk." },
      { title: "Book the appointment",
        body: "Tap an open slot or pick a date and time. Leave the rep on **No rep yet**: reps are assigned the night before. Add notes like a gate code. Tap **Add lead**; the customer gets their confirmation." },
      { title: "Event sign-up mode",
        body: "At an event? Tap **Event sign-up mode** for the quicker booth form." },
    ],
  },
  {
    slug: "lead-pipeline", track: "office", title: "Work the lead pipeline", emoji: "📥", minutes: 2,
    summary: "New → Attempting → Follow up → Booked → Confirmed.",
    open: { href: "/new-leads", label: "Open Lead pipeline" },
    steps: [
      { title: "The board", shot: "of-leadpipe",
        body: "**Lead pipeline** has every lead from the website, ads and events: **New**, **Attempting**, **Follow up**, **Booked**, **Confirmed**, **Not interested**. Switch between **List** and **Board**, and filter by source." },
      { title: "Moving leads",
        body: "Cards move on their own when you log a call or book. Drag a card (or use Move to) when you need to. Moving a booked lead to **Confirmed** sends it to the Sales pipeline for a rep." },
      { title: "Confirmations",
        body: "Customers get a text/email the day before to Confirm or Reschedule. Their answer updates the appointment, and \"Call me\" answers come to you." },
    ],
  },
  {
    slug: "assign-reps", track: "office", title: "Assign reps (the night before)", emoji: "🧭", minutes: 3,
    summary: "Give every confirmed appointment a rep.",
    open: { href: "/calendar", label: "Open Assign Sales Appointment" },
    steps: [
      { title: "Assign Sales Appointment", shot: "of-assign",
        body: "More › **Assign Sales Appointment** shows the day or week with a map. Tap **No rep yet** to see what still needs a rep, then pick the rep on each one. The map helps you keep each rep's day close together." },
      { title: "From the calendar", shot: "of-schedule",
        body: "On **Calendar** Day view each rep has a column, with an **Unassigned** column first. Pick a rep on the card, or drag the card to a rep's column: the time stays the same." },
      { title: "What happens",
        body: "The rep gets a phone alert right away (and a 6:30 AM summary), and the customer gets a \"Meet your rep\" message with the rep's photo." },
    ],
  },
  {
    slug: "change-rep-office", track: "office", title: "Change the rep", emoji: "🔄", minutes: 1,
    summary: "Move one appointment to another rep.",
    steps: [
      { title: "Change rep", shot: "of-changerep",
        body: "On the customer page, on the appointment card, tap **✏️ Change rep**, pick the rep (it shows who's off, and who already has an appointment then; you can still pick them) and tap **Save**. Only Sales Reps are listed. The new rep is alerted and the customer is told who's coming." },
    ],
  },
  {
    slug: "open-slots-office", track: "office", title: "Open slots", emoji: "🎯", minutes: 1,
    summary: "How many appointments each time can still take.",
    open: { href: "/slots", label: "Open slots" },
    steps: [
      { title: "Open slots", shot: "of-slots",
        body: "**Open slots** shows how many appointments we still need this week and which times have room. Every time takes one appointment per sales rep; reps' time off takes them out. Managers set the real numbers with **Edit times & numbers**, where **How far ahead the board shows** goes up to three months." },
      { title: "A date further out",
        body: "Managers: use **📅 Set any date** on the board (on the **🚗 Tucson** tab for Tucson) to open any day up to a year out and set its own times and numbers. **Change this day only** does the same for a day already on the board." },
    ],
  },
  {
    slug: "invoices", track: "office", title: "Invoices and payments", emoji: "🧾", minutes: 2,
    summary: "One invoice per job, payments, and what's owed.",
    open: { href: "/invoices", label: "Open Invoices" },
    steps: [
      { title: "Invoices", shot: "of-invoices",
        body: "**Invoices** shows what's unpaid, past due and collected this month. Each job has one invoice for the full price; the deposit and every payment after are recorded on it. Tap one to record a check or card payment, or tap **Charge card on file** when the customer saved their card at signing." },
      { title: "GoodLeap funding",
        body: "GoodLeap pays after the job is complete and submitted for funding. Record the funding only when it arrives." },
    ],
  },
  {
    slug: "production", track: "office", title: "Production pipeline", emoji: "🛠️", minutes: 2,
    summary: "Sold jobs from Scheduled By Rep to Closed Out.",
    open: { href: "/production", label: "Open Production" },
    steps: [
      { title: "The board", shot: "of-production",
        body: "Jobs land in **Scheduled By Rep** when the rep books the install. BBQ islands start in **To Order** so they get ordered early, and pergolas have their own Pergola installs board. Each card shows the value, project manager, install date and checklist. Use **Call** or the **Stage** picker on each card." },
    ],
  },
  {
    slug: "users-training", track: "office", title: "Add users and assign training", emoji: "👥", minutes: 2, who: "Owner & Admin",
    summary: "Give someone a login and make sure they're trained.",
    open: { href: "/settings/users", label: "Open Settings › Users" },
    steps: [
      { title: "Add a user", shot: "ad-users",
        body: "Settings › **Users** › **Add a user**: full name, email (their login), phone and role. They get a temporary password; new Sales Reps e-sign their onboarding paperwork before RyzeOS opens." },
      { title: "Training", shot: "ad-training",
        body: "Settings › **Training** shows who has finished their walkthrough. Tap **Assign** (or assign to everyone who hasn't finished) and it opens on their next screen. Send them this library too: More › Training." },
    ],
  },
  {
    slug: "reports", track: "office", title: "Reports", emoji: "📈", minutes: 1, who: "Owner & Admin",
    summary: "Sales, setters, lead sources and lead quality.",
    open: { href: "/reports", label: "Open Reports" },
    steps: [
      { title: "Reports", shot: "ad-reports",
        body: "**Reports** has tabs for **Sales**, **Setters**, **Lead sources** and **Lead quality**, for this month, last month, the quarter or your own dates. **Download spreadsheet** gives you the numbers in Excel." },
    ],
  },
  {
    slug: "office-tools", track: "office", title: "Messages and Onyx", emoji: "💬", minutes: 1,
    summary: "Team chat and quick answers.",
    steps: [
      { title: "Messages", shot: "messages", body: "Tap 💬 at the top for channels and direct messages with the team." },
      { title: "Onyx", shot: "onyx", body: "Tap the Onyx circle and ask, like \"which appointments tomorrow have no rep?\" Tap the waveform to talk instead of typing." },
    ],
  },
];

export const lessonBySlug = (slug: string) => LESSONS.find((l) => l.slug === slug) ?? null;
export const lessonsFor = (track: TrackKey) => LESSONS.filter((l) => l.track === track);
export const trackInfo = (key: string) => TRACKS.find((t) => t.key === key) ?? TRACKS[0];
/** The tab someone lands on: their role's track (Sales for anyone not listed). */
export const trackForRole = (roleKey: string): TrackKey => TRACKS.find((t) => t.roles.includes(roleKey))?.key ?? "sales";
/** The next lesson in the same track, for the "Next lesson" button. */
export function nextLesson(slug: string) {
  const l = lessonBySlug(slug);
  if (!l) return null;
  const list = lessonsFor(l.track);
  return list[list.indexOf(l) + 1] ?? null;
}
