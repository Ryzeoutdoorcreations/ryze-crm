import { db } from "./db";
import { DEFAULT_CHOICES, DEFAULT_COSTS, DEFAULT_PRICES } from "./pergola-design";
import { DEFAULT_BBQ_CHOICES as BBQ, DEFAULT_BBQ_COSTS as BBQC, DEFAULT_BBQ_PRICES as BBQP } from "./bbq-design";

/** Defaults; any key can be overridden by a row in the Setting table (Settings screen). */
export const SETTING_DEFAULTS = {
  "quotes.discountApprovalPercent": 10, // discounts above this % of the subtotal need a manager
  "sales.monthlyGoal": 0, // Home page scoreboard (David 2026-12-22): the company's sales goal for a month, in dollars. 0 = no goal bar
  // Company story video texted to customers from their conversation (David 2026-12-31). Settings > Customer messages. "" = none loaded.
  "texts.storyVideo": "", // the TextMedia id
  "texts.storyText": "Hi {first}, here's a quick look at who we are at Ryze Outdoor Creations.",
  "quotes.expiryDays": 15, // David 2026-11-29: a proposal is good for 15 days from the date it was sent (or presented)
  "quotes.minMarginPercent": 35, // margin warning threshold
  "quotes.maxRaisePercent": 15, // Price raise (David 2026-12-09): the most a rep can raise every line of a quote by, in %. 0 = the Price raise card is hidden. src/lib/price-raise.ts
  "quotes.showLinePrices": 0, // David 2026-11-28: customers see quantities only. 1 = customers see the price of each item on their proposal; 0 = only totals and upgrade prices
  "quotes.taxRatePercent": 0, // Arizona TPT varies by city; set per company policy
  // "What happens next" on the proposal and after signing: one step per line, "Step | timing | details" (timing and details optional).
  "proposal.timeline": "Sign & deposit | Today | Your rep picks your install date with you.\nWelcome call | Within 2 days | Our project team calls to introduce themselves and go over next steps.\nPre-production | Before install | Your materials are ordered and sent to your home, typically the day before install (sometimes up to 2 days before).\nInstall | Your install date | Our crew builds your project.\nFinalized project | Install complete | Our crew walks your project with you to make sure everything is perfect.", // David's wording, 2026-11-28
  // Home page "quote of the day": one per line, "quote | who said it". Empty = the built-in list.
  "home.quotes": "",
  // Report a bug (David 2026-12-07): 1 = each new report starts the GitHub auto-fix right away; 0 = an Owner/Admin taps Fix it.
  "bugs.autoFix": 1,
  // Banner at the top of every customer proposal (David 2026-12-02: the same for every client, never the job's drawing).
  // 0 = no photo uploaded yet: the Ryze brand gradient shows. Otherwise the upload's version stamp (the photo itself is in Setting "proposal.bannerImage").
  "proposal.bannerVersion": 0,
  "proposal.bannerPosition": "center", // which part of the photo stays in view when it's cropped: top, center or bottom
  "quotes.minYardPhotos": 3, // No longer used (2026-11-30): replaced by photos.minBeforeInstall
  "photos.minBeforeInstall": 3, // David 2026-11-30: photos the customer must have before the rep can schedule the install
  // Company details in the header of every customer proposal (David 2026-11-29). Edit in Settings > Contracts.
  // 3D pergola designer (David 2026-12-03). Placeholders until David sends Ryze's real lists. Colors: "Name | #hex" per line; fans and lights: one per line.
  // Edit in Settings > Pergola designer. Defaults live in src/lib/pergola-design.ts (DEFAULT_CHOICES).
  "pergola.postColors": DEFAULT_CHOICES.postColors,
  "pergola.rafterColors": DEFAULT_CHOICES.rafterColors,
  "pergola.coverColors": DEFAULT_CHOICES.coverColors,
  "pergola.ceilingColors": DEFAULT_CHOICES.ceilingColors,
  "pergola.fans": DEFAULT_CHOICES.fans,
  "pergola.lights": DEFAULT_CHOICES.lights,
  // Pergola prices (David 2026-12-03): the designer writes these onto the quote. Edit in Settings > Pergola designer.
  "pergola.price.perSqft": DEFAULT_PRICES.perSqft,
  "pergola.price.attached": DEFAULT_PRICES.attached,
  "pergola.price.post": DEFAULT_PRICES.post,
  "pergola.price.fan": DEFAULT_PRICES.fan,
  "pergola.price.light": DEFAULT_PRICES.light,
  "pergola.price.privacyPerSqft": DEFAULT_PRICES.privacyPerSqft,
  "pergola.price.permit": DEFAULT_PRICES.permit,
  "pergola.cost.perSqft": DEFAULT_COSTS.perSqft,
  "pergola.cost.attached": DEFAULT_COSTS.attached,
  "pergola.cost.post": DEFAULT_COSTS.post,
  "pergola.cost.fan": DEFAULT_COSTS.fan,
  "pergola.cost.light": DEFAULT_COSTS.light,
  "pergola.cost.privacyPerSqft": DEFAULT_COSTS.privacyPerSqft,
  // 3D BBQ island & fire pit builder (David 2026-12-03). Edit in Settings > BBQ island designer. Defaults in src/lib/bbq-design.ts.
  "bbq.counterStyles": BBQ.counterStyles,
  "bbq.counterColors": BBQ.counterColors,
  "bbq.stuccoColors": BBQ.stuccoColors,
  "bbq.stoneColors": BBQ.stoneColors,
  /** Price book items added to / taken out of the builder's "Grill & accessories" list by hand (product ids, one per line). */
  "bbq.addedProducts": "",
  "bbq.removedProducts": "",
  /** Item type / width set by hand, JSON {productId: {kind, w}} */
  "bbq.itemTypes": "",
  "bbq.price.islandPerFt": BBQP.islandPerFt,
  "bbq.price.stonePerSqft": BBQP.stonePerSqft,
  "bbq.price.barPerFt": BBQP.barPerFt,
  "bbq.price.pitGas": BBQP.pitGas,
  "bbq.price.gasLine": BBQP.gasLine,
  "bbq.price.permit": BBQP.permit,
  /** BBQ island delivery fee, once on every quote option with an island (David 2026-12-09, src/lib/bbq-delivery.ts) */
  "bbq.price.delivery": BBQP.delivery,
  "bbq.cost.islandPerFt": BBQC.islandPerFt,
  "bbq.cost.stonePerSqft": BBQC.stonePerSqft,
  "bbq.cost.barPerFt": BBQC.barPerFt,
  "bbq.cost.pitGas": BBQC.pitGas,
  "bbq.cost.gasLine": BBQC.gasLine,
  "bbq.cost.delivery": BBQC.delivery,
  "company.address": "190 E Corporate Pl, Suite 4, Chandler, AZ 85225",
  "company.phone": "480-431-6497",
  "company.roc": "343847",
  "contracts.depositPercent": 10, // deposit for GoodLeap-financed contracts (% of the contract price)
  // David 2026-12-01: other financing companies to try when GoodLeap doesn't approve a customer, one per line. Edit in Settings > Contracts.
  "financing.otherLenders": "",
  "contracts.cashDepositPercent": 50, // David 2026-11-28: deposit when paying by card/check, due at signing (% of the contract price)
  "arcsite.priceSource": "arcsite", // "arcsite" = keep the rep's ArcSite prices; "pricebook" = re-price matched lines from the price book
  "arcsite.projectOwner": "",
  // Siro (David 2026-12-20): the integration connection ID from Siro's web app (Integrations page). Used by the Start recording
  // link and to link unlinked recordings to their appointment. Edit in Settings > Integrations > Siro.
  "siro.integrationConnectionId": "",
  // Siro user id → RyzeOS user id, learned automatically from recordings Siro linked itself (JSON). src/lib/siro-match.ts
  "siro.userMap": "",
  // Site drawings (2026-12-03): default price book items per shape type, as JSON {"turf":[{"productId":"…","basis":"measure","factor":1}]}. Set from the drawing screen.
  "drawings.kits": "",
  // Custom drawing shapes (Settings > Drawing shapes, David 2026-12-03): JSON [{ id, name, data: DrawingData, productIds, updatedAt }]
  "drawings.symbols": "",
  // Shapes library (David 2026-12-10): built-in library shapes a manager took out, JSON ["lib:car", "rect", ...] (src/lib/shape-library.ts)
  "drawings.libraryHidden": "",
  // Line look per price book item (David 2026-12-03): JSON {"productId": {"color": "#dc2626", "dash": "dashed"}}; new lines drawn with that item start with it
  // Fill colours & textures the Fill tool offers (Settings > Drawing shapes, David 2026-12-03): JSON DrawFill[]; empty = the built-in set
  "drawings.fills": "",
  // Design tool product list sections, in order (Price book > Design tool, David 2026-12-03): JSON ["Turf", "Pavers & hardscape", ...]
  "drawings.sections": "",
  // Operations & Logistics by distance (David 2026-12-03): clients farther than ops.farMiles from the office get the far item
  "ops.farMiles": 30,
  "ops.nearId": "",
  "ops.farId": "",
  // the standard (in town) area drawn on the map, JSON [[lat, lng], ...]; outside it is out of town. Empty = use ops.farMiles
  "ops.zone": "",
  // Out-of-town prices (David 2026-12-09): on out-of-town jobs (same test as above) price book lines go up by this much
  // per sq ft / per linear ft (block walls per ft of wall). Each item can set its own amount. town.on 0 = off. src/lib/out-of-town.ts
  "town.on": 1,
  "town.sqft": 1,
  "town.linft": 1,
  "drawings.lineLooks": "", // ArcSite user (email) who owns projects the CRM makes when the rep isn't an ArcSite user or no rep is assigned yet
  "goodleap.categoryId": "",
  "goodleap.submitterEmail": "", // GoodLeap user who sends applications when the rep has no GoodLeap login (Settings > Integrations) // GoodLeap install category used for payment options on quotes (Settings > Integrations)
  // Team messaging for the Field Crew role (mostly subcontractors): "added" = only conversations they're added to
  // (DMs and private channels), never the company-wide channels; "all" = same as staff; "none" = no Messages at all.
  "messages.fieldCrew": "added",
  // Sale celebrations (David 2026-12-02): 1 = post a card in #show-me-the-money in Messages when a customer signs; 0 = off. Settings > Sale celebrations.
  "celebrations.enabled": 1,
  // Link to the RyzeOS iPhone/iPad app (App Store or TestFlight invite) put in new users' login emails. Empty = tell them to add ryzeos.net to their Home Screen. Edit in Settings > Users.
  "users.appLink": "",
  // MOD managers (David 2026-12-16): who can be picked as "who took the MOD call", JSON ["userId", ...]. Empty = everyone active
  // with the Owner, Admin or Sales Manager role. Edit in Settings > Users. src/lib/mod-call.ts
  "mod.managers": "",
  "app.minVersion": "", // iPhone/iPad app versions older than this must update (no "Later" on the popup); "" = just suggest the newest App Store version
  "texts.reminderMinutes": 30, // a customer's text nobody has answered for this long (business hours) reminds office staff once; 0 = off
  "ai.enabled": 1, // 1 = the team's AI assistant is on; 0 = off for everyone (Settings > AI assistant)
  "ai.voice": "Algenib", // David 2026-11-29 picked Algenib: Google Cloud voice for reading answers aloud; one of VOICES in src/lib/ai/voice.ts
  // How the voice should sound (Google Gemini voices follow it). Empty = Google's Chirp 3 HD voice with no style.
  "ai.voiceStyle": "Friendly, upbeat and natural, like a helpful coworker giving a quick update. Brisk pace, clear, American English. Not robotic or salesy.",
  // Who reads answers aloud (David 2026-12-04 asked for more natural voices with speed control): "google" or "elevenlabs" (needs ELEVENLABS_API_KEY).
  "ai.voiceProvider": "google",
  "ai.elevenVoice": "", // ElevenLabs voice id picked in Settings > AI assistant; empty = the first voice on the account
  "ai.elevenModel": "eleven_flash_v2_5", // eleven_flash_v2_5 (fastest, $0.04/1K chars) or eleven_multilingual_v2 (most natural, $0.08/1K)
  "ai.voiceSpeed": 1, // reading speed for both providers, 0.7 to 1.2 (1 = normal)
  // AI Command Center (David 2026-12-18): 1 = every AI agent is stopped (the red Stop all agents switch). Agents arrive in
  // phase 2; their runner must check agentsStopped() in src/lib/command-center/access.ts before every run. Onyx isn't affected.
  "agents.stopAll": 0,
  // Carter (David 2026-12-27), all off until David turns each one on: Command Center > Carter
  "carter.on": 0, // takes over the deals the Owner gives him and drafts texts for approval
  "carter.all": 0, // takes over every deal past the rep's 72 hours, not only the ones given to him
  "carter.sending": 0, // approved texts really go to customers
  "agents.monthlyBudget": 0, // AI Command Center phase 2: dollars a month all agents together may spend; 0 = no real AI calls
  "ai.monthlyBudget": 50, // David 2026-11-29: the assistant stops answering for the rest of the month once this many dollars are spent
  "commissions.ratePercent": 10, // David 2026-11-29: 10% of the gross contract total. Since 2026-12-30 only for sales not on the signed addendum's tiers (below)
  // Signed commission addendum (David 2026-12-30): 8% while the month is open; its closing ratio then sets the rate for every job sold that month. src/lib/commission-tiers.ts
  "commissions.baseRatePercent": 8,
  "commissions.tiers": "20 | 10\n30 | 11", // "closing ratio from % | commission %" per line; the last tier has no top
  "commissions.tiersFrom": "2027-01", // first month (YYYY-MM) sold jobs are on the tiers
  // GoodLeap dealer fee by loan plan, one per line "Plan | fee %" (the plans Ryze uses, from David 2026-11-29; fees match GoodLeap's HE rate sheet updated 10.16.2026).
  // The PM picks the customer's plan when finalizing a commission and its fee fills in. Edit on Commissions & sub pay > Commission rules.
  "goodleap.dealerFees": "5 yr 6.99% | 12.75\n5 yr 7.99% | 10.75\n5 yr 8.99% | 9.25\n5 yr 9.99% | 7.25\n5 yr 10.99% | 4.75\n5 yr 11.99% | 3.5\n5 yr 12.99% | 1\n7 yr 6.99% | 14.25\n7 yr 7.99% | 12.25\n7 yr 8.99% | 9.75\n7 yr 9.99% | 7.5\n7 yr 10.99% | 4.75\n7 yr 11.99% | 3.5\n7 yr 12.99% | 1\n10 yr 6.99% | 16.25\n10 yr 7.99% | 13.5\n10 yr 8.99% | 10.5\n10 yr 9.99% | 7.75\n10 yr 10.99% | 4.75\n10 yr 11.99% | 3.5\n10 yr 12.99% | 1\n12 yr 6.99% | 16.75\n12 yr 7.99% | 13.75\n12 yr 8.99% | 10.75\n12 yr 9.99% | 7.75\n12 yr 10.99% | 4.75\n12 yr 11.99% | 3.5\n12 yr 12.99% | 1\n15 yr 6.99% | 17.75\n15 yr 7.99% | 14.25\n15 yr 8.99% | 11.25\n15 yr 9.99% | 8.25\n15 yr 10.99% | 4.75\n15 yr 11.99% | 3.5\n15 yr 12.99% | 1\nNo interest, no payment 12 mo | 9.5\nNo interest, with payment 12 mo | 7\nAny term 13.49% | 0",
  // Events team (2026-11-30). Bonuses are paid to the event worker credited with the lead; a worker's own amount on the Team page wins.
  // David 2026-11-29: one or the other per lead: $40 when the appointment ran (demo), or $100 when it sold.
  "events.ranBonus": 40,
  "events.soldBonus": 100,
  "events.payPeriod": "biweekly", // David 2026-11-29: every two weeks. "weekly" or "biweekly", lined up with events.payPeriodStart
  "events.payPeriodStart": "2026-12-07", // first day of any pay period (YYYY-MM-DD); periods repeat every 14 (or 7) days from it. Settings › Events (David 2026-12-16)
  // David 2026-11-29: mileage is home → event → home, minus 12 miles, at $0.655 a mile (so the 12 miles take off $7.86). Per day worked.
  "events.mileageRate": 0.655,
  "events.mileageDeductMiles": 12,
  "events.closeGraceMinutes": 15, // breakdown time (David 2026-12-10): anyone still on the clock is clocked out this long after the event closes, and paid to then
  "events.radiusFeet": 1000, // default geofence for new events: farther than this from the booth clocks a worker out
  // Commission payday (David 2026-12-09): a finalized commission is paid on the next payday after it's finalized.
  // Every other Friday, with January 8, 2027 as a payday (David 2026-12-30); 2026-12-11 is four weeks before it.
  // payWeekday 0 = Sunday ... 5 = Friday. payFrequency "weekly" or "biweekly"; biweekly paydays line up with payAnchor (any past payday, YYYY-MM-DD).
  "commissions.payWeekday": 5,
  "commissions.payFrequency": "biweekly",
  "commissions.payAnchor": "2026-12-11",
  "commissions.cutoffDays": 7, // David 2026-12-30: payroll cutoff is the Friday before payday; earned after it = the payday after. 0 = no cutoff
  "commissions.maxConcessionPercent": 15, // David 2026-11-29: discount + GoodLeap dealer fee together can't pass this % of the project
  // Placeholder until Ryze supplies its own contract language (Settings > Contracts).
  "contracts.terms": "RYZE OUTDOOR CREATIONS STANDARD TERMS (placeholder: replace in Settings > Contracts before sending contracts)\n\n1. Scope. Ryze will perform the work listed above at the property shown.\n2. Price and payment. The customer agrees to the contract price. The deposit is due at signing; the balance is due as set out above.\n3. Changes. Changes to the scope must be agreed in writing and may change the price and schedule.\n4. Schedule. Start dates are estimates and may move for weather, permits, HOA approval or material availability.\n5. Warranty. Workmanship and product warranties are as provided separately by Ryze and the manufacturers.",
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;

type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K] extends number ? number : string;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  return ((row?.value as SettingValue<K> | undefined) ?? SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>, userId: string) {
  await db.setting.upsert({ where: { key }, update: { value, updatedById: userId }, create: { key, value, updatedById: userId } });
}
