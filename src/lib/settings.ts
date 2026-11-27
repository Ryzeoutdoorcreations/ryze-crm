import { db } from "./db";

/** Defaults; any key can be overridden by a row in the Setting table (Settings screen). */
export const SETTING_DEFAULTS = {
  "quotes.discountApprovalPercent": 10, // discounts above this % of the subtotal need a manager
  "quotes.expiryDays": 30,
  "quotes.minMarginPercent": 35, // margin warning threshold
  "quotes.taxRatePercent": 0, // Arizona TPT varies by city; set per company policy
} as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting<K extends SettingKey>(key: K): Promise<(typeof SETTING_DEFAULTS)[K]> {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as (typeof SETTING_DEFAULTS)[K]) ?? SETTING_DEFAULTS[key];
}
