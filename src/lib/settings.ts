import { db } from "./db";

/** Defaults; any key can be overridden by a row in the Setting table (Settings screen). */
export const SETTING_DEFAULTS = {
  "quotes.discountApprovalPercent": 10, // discounts above this % of the subtotal need a manager
  "quotes.expiryDays": 30,
  "quotes.minMarginPercent": 35, // margin warning threshold
  "quotes.showLinePrices": 0, // David 2026-11-28: customers see quantities only. 1 = customers see the price of each item on their proposal; 0 = only totals and upgrade prices
  "quotes.taxRatePercent": 0, // Arizona TPT varies by city; set per company policy
  // "What happens next" on the proposal and after signing: one step per line, "Step | timing | details" (timing and details optional).
  "proposal.timeline": "Sign & deposit | Today | Your rep picks your install date with you.\nWelcome call | Within 2 days | Our project team calls to introduce themselves and go over next steps.\nPre-production | Before install | Your materials are ordered and sent to your home, typically the day before install (sometimes up to 2 days before).\nInstall | Your install date | Our crew builds your project.\nFinalized project | Install complete | Our crew walks your project with you to make sure everything is perfect.", // David's wording, 2026-11-28
  // Home page "quote of the day": one per line, "quote | who said it". Empty = the built-in list.
  "home.quotes": "",
  "quotes.minYardPhotos": 3, // David 2026-11-28: yard photos the rep must add before presenting or sending a quote
  "contracts.depositPercent": 10, // deposit for GoodLeap-financed contracts (% of the contract price)
  "contracts.cashDepositPercent": 50, // David 2026-11-28: deposit when paying by card/check, due at signing (% of the contract price)
  "arcsite.priceSource": "arcsite", // "arcsite" = keep the rep's ArcSite prices; "pricebook" = re-price matched lines from the price book
  "arcsite.projectOwner": "", // ArcSite user (email) who owns projects the CRM makes when the rep isn't an ArcSite user or no rep is assigned yet
  "goodleap.categoryId": "", // GoodLeap install category used for payment options on quotes (Settings > Integrations)
  // Team messaging for the Field Crew role (mostly subcontractors): "added" = only conversations they're added to
  // (DMs and private channels), never the company-wide channels; "all" = same as staff; "none" = no Messages at all.
  "messages.fieldCrew": "added",
  "ai.enabled": 1, // 1 = the team's AI assistant is on; 0 = off for everyone (Settings > AI assistant)
  "ai.voice": "Algenib", // David 2026-11-29 picked Algenib: Google Cloud voice for reading answers aloud; one of VOICES in src/lib/ai/voice.ts
  // How the voice should sound (Google Gemini voices follow it). Empty = Google's Chirp 3 HD voice with no style.
  "ai.voiceStyle": "Friendly, upbeat and natural, like a helpful coworker giving a quick update. Brisk pace, clear, American English. Not robotic or salesy.",
  "ai.monthlyBudget": 50, // David 2026-11-29: the assistant stops answering for the rest of the month once this many dollars are spent
  "commissions.ratePercent": 10, // David 2026-11-29: reps get 10% of the gross contract total, paid once the job is complete and the money is collected
  // GoodLeap dealer fee by loan plan, one per line "Plan | fee %" (from GoodLeap's Comprehensive HE rate sheet, updated 10.16.2026).
  // The PM picks the customer's plan when finalizing a commission and its fee fills in. Edit on Commissions & sub pay > Commission rules.
  "goodleap.dealerFees": "6-mo no-interest promo, 10 yr 15.49% | 6.50\n12-mo no-interest promo, 10 yr 15.49% | 7.00\n5 yr 6.99% | 12.75\n7 yr 6.99% | 14.25\n10 yr 6.99% | 16.25\n12 yr 6.99% | 16.75\n15 yr 6.99% | 17.75\n5 yr 7.49% | 11.75\n7 yr 7.49% | 13.25\n10 yr 7.49% | 15.25\n12 yr 7.49% | 15.75\n15 yr 7.49% | 16.75\n5 yr 7.99% | 10.75\n7 yr 7.99% | 12.25\n10 yr 7.99% | 13.50\n12 yr 7.99% | 13.75\n15 yr 7.99% | 14.25\n5 yr 8.49% | 9.75\n7 yr 8.49% | 11.25\n10 yr 8.49% | 12.50\n12 yr 8.49% | 12.75\n15 yr 8.49% | 13.25\n5 yr 8.99% | 9.25\n7 yr 8.99% | 9.75\n10 yr 8.99% | 10.50\n12 yr 8.99% | 10.75\n15 yr 8.99% | 11.25\n5 yr 9.49% | 8.25\n7 yr 9.49% | 8.75\n10 yr 9.49% | 9.50\n12 yr 9.49% | 9.75\n15 yr 9.49% | 10.25\n5 yr 9.99% | 7.25\n7 yr 9.99% | 7.50\n10 yr 9.99% | 7.75\n12 yr 9.99% | 7.75\n15 yr 9.99% | 8.25\n5 yr 10.49% | 6.25\n7 yr 10.49% | 6.50\n10 yr 10.49% | 6.75\n12 yr 10.49% | 6.75\n15 yr 10.49% | 7.25\n5 yr 10.99% | 4.75\n7 yr 10.99% | 4.75\n10 yr 10.99% | 4.75\n12 yr 10.99% | 4.75\n15 yr 10.99% | 4.75\n5 yr 11.49% | 3.75\n7 yr 11.49% | 3.75\n10 yr 11.49% | 3.75\n12 yr 11.49% | 3.75\n15 yr 11.49% | 3.75\n5 yr 11.99% | 3.50\n7 yr 11.99% | 3.50\n10 yr 11.99% | 3.50\n12 yr 11.99% | 3.50\n15 yr 11.99% | 3.50\n5 yr 12.49% | 2.50\n7 yr 12.49% | 2.50\n10 yr 12.49% | 2.50\n12 yr 12.49% | 2.50\n15 yr 12.49% | 2.50\n5 yr 12.99% | 1.00\n7 yr 12.99% | 1.00\n10 yr 12.99% | 1.00\n12 yr 12.99% | 1.00\n15 yr 12.99% | 1.00\n5 yr 13.49% | 0.00\n7 yr 13.49% | 0.00\n10 yr 13.49% | 0.00\n12 yr 13.49% | 0.00\n15 yr 13.49% | 0.00\n3-mo no-payment intro, 10 yr 9.99% | 8.00\n3-mo no-payment intro, 10 yr 11.49% | 6.00\n3-mo no-payment intro, 10 yr 15.49% | 4.50\n6-mo no-payment intro, 10 yr 9.99% | 10.75\n6-mo no-payment intro, 10 yr 11.49% | 9.75\n6-mo no-payment intro, 10 yr 15.49% | 8.00\n12-mo no-payment intro, 10 yr 9.99% | 12.75\n12-mo no-payment intro, 10 yr 11.49% | 11.75\n12-mo no-payment intro, 10 yr 15.49% | 9.50\nEqual Pay 2 yr 0% | 16.25\nEqual Pay 3 yr 0% | 20.25\nEqual Pay 4 yr 0% | 24.25\nEqual Pay 5 yr 0% | 27.25\nEqual Pay 6 yr 0% | 30.25",
  // Events team (2026-11-30). Bonuses are paid to the event worker credited with the lead; a worker's own amount on the Team page wins.
  // David 2026-11-29: one or the other per lead: $40 when the appointment ran (demo), or $100 when it sold.
  "events.ranBonus": 40,
  "events.soldBonus": 100,
  "events.payPeriod": "biweekly", // David 2026-11-29: every two weeks. "weekly" (Monday to Sunday) or "biweekly" (every other Monday from 2026-11-30)
  // David 2026-11-29: mileage is home → event → home, minus 12 miles, at $0.655 a mile (so the 12 miles take off $7.86). Per day worked.
  "events.mileageRate": 0.655,
  "events.mileageDeductMiles": 12,
  "events.closeGraceMinutes": 30, // anyone still on the clock this long after an event closes is clocked out at closing time
  "events.radiusFeet": 1000, // default geofence for new events: farther than this from the booth clocks a worker out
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
