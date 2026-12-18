/** Pure money math for quotes, shared by the editor, the customer page and tests. */
export type LineLike = { quantity: number | string | { toString(): string }; unitPrice: number | string | { toString(): string }; unitCost: number | string | { toString(): string }; isOptional: boolean };

const n = (v: LineLike["quantity"]) => Number(v);
const r2 = (v: number) => Math.round(v * 100) / 100;

export function optionTotals(lines: LineLike[], includeOptional: boolean | Set<number> = false) {
  let price = 0, cost = 0;
  lines.forEach((l, i) => {
    const on = !l.isOptional || includeOptional === true || (includeOptional instanceof Set && includeOptional.has(i));
    if (!on) return;
    price += n(l.quantity) * n(l.unitPrice);
    cost += n(l.quantity) * n(l.unitCost);
  });
  const margin = price > 0 ? ((price - cost) / price) * 100 : 0;
  return { price: r2(price), cost: r2(cost), profit: r2(price - cost), margin: Math.round(margin * 10) / 10 };
}

export function applyDiscount(subtotal: number, discount: number) {
  const d = Math.min(Math.max(discount, 0), subtotal);
  return { total: r2(subtotal - d), percent: subtotal > 0 ? (d / subtotal) * 100 : 0 };
}

/** A discount typed as a percent (Quote.discountPercent), in dollars off this price, to the cent. */
export const discountFromPercent = (subtotal: number, pct: number) => r2((Math.max(0, subtotal) * Math.min(Math.max(pct, 0), 100)) / 100);

/**
 * Price raise (David 2026-12-09): how much of an option's price is the rep's raise (QuoteLineItem.raiseUp per unit),
 * counting the same lines optionTotals counts.
 */
export function raiseTotal(lines: (LineLike & { raiseUp?: LineLike["quantity"] | null })[]) {
  return r2(lines.reduce((s, l) => s + (l.isOptional || !l.raiseUp ? 0 : n(l.quantity) * n(l.raiseUp)), 0));
}

/** The per-unit raise for a price before raising: pct % of it, to the cent. */
export const raiseFor = (base: number, pct: number) => (pct > 0 ? r2((base * pct) / 100) : 0);

/**
 * Discount measured from the price before the raise (David 2026-12-09: "the 15% discount is only counted away from
 * the original price"). Discounting the raise back off costs nothing; only what goes below the original counts.
 */
export function offOriginal(subtotal: number, discount: number, raise: number) {
  const original = r2(Math.max(0, subtotal - raise));
  const off = r2(Math.max(0, discount - raise));
  return { original, off, percent: original > 0 ? Math.round((off / original) * 10000) / 100 : 0 };
}

/** The option the stored quote total is built from (largest required-items price) and its raise. */
export function bestOption<O extends { lineItems: (LineLike & { raiseUp?: LineLike["quantity"] | null })[] }>(options: O[]) {
  let best: O | null = null, price = 0;
  for (const o of options) { const p = optionTotals(o.lineItems).price; if (!best || p > price) { best = o; price = p; } }
  return { option: best, price: Math.max(0, price), raise: best ? raiseTotal(best.lineItems) : 0 };
}
