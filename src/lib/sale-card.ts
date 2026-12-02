/**
 * The sale celebration card posted in #show-me-the-money when a customer signs (David, 2026-12-02).
 * Shared by the server (src/lib/sale-celebration.ts) and the card in Messages (src/components/chat/sale-card.tsx).
 * Only what the whole sales team may see: revenue and discount. Never cost, margin or commission.
 */
export type SaleCard = {
  type: "sale";
  contractId: string;
  contractNumber: number;
  repId: string | null;
  repName: string;
  /** The rep's profile photo (relative URL), or null to show initials */
  repPhoto?: string | null;
  customerName: string;
  /** City of the job, e.g. "Gilbert" */
  city: string | null;
  /** What they bought: the approved option or quote title */
  what: string | null;
  /** Contract total (what the customer pays) */
  revenue: number;
  /** Discount given off the subtotal, in dollars and % */
  discount: number;
  discountPercent: number;
  paymentMethod: "cash" | "financing";
  /** Install day the rep picked (ISO, Arizona 7 AM), or null until it's picked */
  installAt: string | null;
  /** The rep's signed contracts this month (Arizona time), including this one */
  repMonthSales: number;
  repMonthRevenue: number;
  cancelled?: boolean;
  /** Settings preview only */
  sample?: boolean;
};

export const SALE_CHANNEL = "show-me-the-money";

export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export const installLabel = (iso: string | null, long = false) => (iso
  ? new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric" })
  : null);

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
export const monthLine = (c: Pick<SaleCard, "repMonthSales" | "repMonthRevenue">) =>
  c.repMonthSales <= 1 ? "First sale of the month!" : `${ordinal(c.repMonthSales)} sale this month · ${money(c.repMonthRevenue)} sold`;

/** Plain-text version: the conversation preview, search, and the phone notification ("Mike Smith: 🎉 just sold …"). */
export function saleText(c: SaleCard) {
  if (c.cancelled) return `❌ Contract #${c.contractNumber} with ${c.customerName} was cancelled.`;
  const install = installLabel(c.installAt);
  return `🎉 just sold ${money(c.revenue)} to ${c.customerName}!${c.discount > 0 ? ` (${money(c.discount)} discount)` : ""}${install ? ` Install ${install}.` : ""}`;
}
