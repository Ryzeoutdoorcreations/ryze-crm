/**
 * Quote discount approvals (David 2026-12-20, Apex/Carter governance v1.0): a rep may give up to the Settings limit
 * (quotes.discountApprovalPercent, 10%) on their own; above that a manager with Quotes › Approve (the MOD) can approve
 * through 15%; above 15% only David or a Super Admin can. RyzeOS has no "Super Admin" role, so until David names one,
 * that tier is the Owner and Admin (general_manager) roles. The percent is measured the same way as today (from the
 * price before any price raise), exact, no rounding.
 */
export const OWNER_TIER_PERCENT = 15;
export const OWNER_TIER_ROLES = ["owner", "general_manager"] as const;

export type DiscountTier = "none" | "manager" | "owner";

export const isOwnerTier = (roleKey: string | null | undefined) => (OWNER_TIER_ROLES as readonly string[]).includes(roleKey ?? "");

export function discountTier(percent: number, limit: number): DiscountTier {
  if (percent > OWNER_TIER_PERCENT) return "owner";
  if (percent > limit) return "manager";
  return "none";
}

/** Can this person approve (or give without asking) a discount of this size? */
export function canApproveDiscount(p: { percent: number; limit: number; canApprove: boolean; roleKey: string | null | undefined }) {
  const tier = discountTier(p.percent, p.limit);
  if (tier === "owner") return isOwnerTier(p.roleKey);
  if (tier === "manager") return p.canApprove;
  return true;
}

export const tierLabel = (tier: DiscountTier, limit: number) =>
  tier === "owner" ? `over ${OWNER_TIER_PERCENT}%, so it needs David or an Admin` : tier === "manager" ? `over the ${limit}% limit and needs manager approval` : "";
