/** GoodLeap loan plans and their dealer fees (setting goodleap.dealerFees, "Plan | fee %" per line). */
import { getSetting } from "./settings";

export type Plan = { name: string; fee: number };

export function parsePlans(text: string): Plan[] {
  return text.split(/\r?\n/).map((l) => l.split("|").map((x) => x.trim()))
    .filter(([n, f]) => n && f !== undefined && f !== "" && isFinite(Number(f))).map(([name, f]) => ({ name, fee: Number(f) }));
}

export const goodleapPlans = async () => parsePlans(await getSetting("goodleap.dealerFees"));

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Discount + dealer fee against the cap (David 2026-11-29: over it only warns the rep; the PM can take the overage off the commission). */
export function concession(discountPct: number, feePct: number, capPct: number) {
  const totalPct = r2(discountPct + feePct);
  return { totalPct, overPct: r2(Math.max(0, totalPct - capPct)) };
}
