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
  /** The quote this contract came from, so tapping the card opens it (cards posted before 2026-12-10 lack it) */
  quoteId?: string;
  /** Whether the customer has picked how they pay yet (they pick right after signing) */
  paymentChosen?: boolean;
  /** Financing company when financed ("GoodLeap" unless another lender took it) */
  lender?: string | null;
  financingApproved?: boolean;
  /** Money collected so far on the contract's invoice (deposit and any later payments, refunds taken off) */
  collected?: number;
  /** Deposit due on the contract, and whether a manager approved skipping it */
  deposit?: number;
  depositWaived?: boolean;
  /** How the money collected came in, e.g. ["card", "check"] */
  paidWith?: string[];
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

const METHOD: Record<string, string> = { card: "Card", check: "Check", ach: "Bank transfer", cash: "Cash", goodleap: "GoodLeap", financing: "Financing" };

/** Funding source for the card, e.g. { value: "GoodLeap", sub: "Approved ✓" } or { value: "Card", sub: "Paying direct" }. */
export function fundingLabel(c: SaleCard) {
  if (c.paymentChosen === false) return { value: "Picking now", sub: "Card, check or loan" };
  if (c.paymentMethod === "financing") {
    const lender = c.lender || "GoodLeap";
    return { value: lender, sub: c.financingApproved ? "Approved ✓" : "Waiting on approval" };
  }
  const used = (c.paidWith ?? []).filter((m) => m !== "goodleap" && m !== "financing").map((m) => METHOD[m] ?? m);
  return { value: used.length ? [...new Set(used)].join(" + ") : "Card / check", sub: "Paying direct" };
}

/** Money collected line, e.g. { value: "$12,425", sub: "Deposit paid ✓" }. Null on cards posted before this was tracked. */
export function collectedLabel(c: SaleCard) {
  if (c.collected === undefined) return null;
  const deposit = c.deposit ?? 0;
  const sub = c.depositWaived && c.collected <= 0 ? "No deposit (approved)"
    : deposit > 0 && c.collected >= deposit - 0.005 ? (c.collected >= c.revenue - 0.005 ? "Paid in full ✓" : "Deposit paid ✓")
    : deposit > 0 ? `of ${money(deposit)} deposit` : c.collected > 0 ? "Collected" : "Nothing yet";
  return { value: money(c.collected), sub };
}

/** Plain-text version: the conversation preview, search, and the phone notification ("Mike Smith: 🎉 just sold …"). */
export function saleText(c: SaleCard) {
  if (c.cancelled) return `❌ Contract #${c.contractNumber} with ${c.customerName} was cancelled.`;
  const install = installLabel(c.installAt);
  const funding = c.paymentChosen === false ? null : fundingLabel(c).value;
  const parts = [c.discount > 0 ? `${money(c.discount)} discount` : "full price",
    funding, c.collected ? `${money(c.collected)} collected` : null, install ? `install ${install}` : null].filter(Boolean);
  return `🎉 just sold ${money(c.revenue)} to ${c.customerName}! ${parts.join(" · ")}`;
}
