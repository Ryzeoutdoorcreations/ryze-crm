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
