import { db } from "./db";

/** Defaults; any key can be overridden by a row in the Setting table (Settings screen). */
export const SETTING_DEFAULTS = {
  "quotes.discountApprovalPercent": 10, // discounts above this % of the subtotal need a manager
  "quotes.expiryDays": 30,
  "quotes.minMarginPercent": 35, // margin warning threshold
  "quotes.showLinePrices": 0, // David 2026-11-28: customers see quantities only. 1 = customers see the price of each item on their proposal; 0 = only totals and upgrade prices
  "quotes.taxRatePercent": 0, // Arizona TPT varies by city; set per company policy
  // "What happens next" on the proposal and after signing: one step per line, "Step | timing | details" (timing and details optional).
  "proposal.timeline": "Sign & deposit | Today | Your spot on the schedule is reserved.\nDesign check & HOA | Week 1 | We confirm measurements and send HOA paperwork if your community needs it.\nPermits & materials | Weeks 2–3 | We pull any permits and order your materials.\nInstall | Weeks 3–5 | Our crew builds your project. Most installs take 2–5 days.\nFinal walk-through | Install day | We walk the finished project with you and make sure it's perfect.",
  "contracts.depositPercent": 10, // suggested deposit on a new contract; editable per contract
  "arcsite.priceSource": "arcsite", // "arcsite" = keep the rep's ArcSite prices; "pricebook" = re-price matched lines from the price book
  "arcsite.projectUrl": "", // link to open a project in ArcSite, with {id} where the project id goes (from a project's address in ArcSite on the web)
  "arcsite.projectOwner": "", // ArcSite user (email) who owns projects the CRM makes when the rep isn't an ArcSite user or no rep is assigned yet
  "goodleap.categoryId": "", // GoodLeap install category used for payment options on quotes (Settings > Integrations)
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
