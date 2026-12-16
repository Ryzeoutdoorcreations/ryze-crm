/**
 * MOD (manager on duty) calls (David 2026-12-16): after a sale, the rep says whether they closed it with a MOD call and
 * who took the call. Saved on the deal (Opportunity.modCall / modCallById). Asked in the Sold check-in, in the pop-up after
 * a contract is signed, and on the customer page. Reports › MOD calls counts it.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";

/** Roles whose people can take a MOD call: Owner, Admin and Sales Manager. */
export const MOD_ROLES = ["owner", "general_manager", "sales_manager"];

export type ModPerson = { id: string; name: string };

/** Everyone who can take a MOD call, by name. */
export const modPeople = (): Promise<ModPerson[]> => db.user.findMany({
  where: { active: true, deletedAt: null, role: { key: { in: MOD_ROLES } }, email: { not: "appreview@ryzeos.net" } },
  orderBy: { name: "asc" }, select: { id: true, name: true } });

/** Saves the answer on the deal (it can be changed later), logs it on the customer's timeline. */
export async function saveModCall(opportunityId: string, used: boolean, byId: string | null, userId: string | null) {
  let byName: string | null = null;
  if (used) {
    if (!byId) throw new Error("Who took the MOD call?");
    const by = await db.user.findFirst({ where: { id: byId, deletedAt: null, role: { key: { in: MOD_ROLES } } }, select: { name: true } });
    if (!by) throw new Error("Pick who took the MOD call.");
    byName = by.name;
  }
  const opp = await db.opportunity.update({ where: { id: opportunityId },
    data: { modCall: used, modCallById: used ? byId : null, modCallAt: new Date() }, select: { customerId: true } });
  await db.activity.create({ data: { type: "note", body: used ? `📞 Closed with a MOD call (${byName})` : "Closed without a MOD call", customerId: opp.customerId, opportunityId, userId } });
  await audit(userId, "opportunity", opportunityId, "mod_call", { used, byId: used ? byId : null });
}

/** Signed sales that still count: the same rule as the reports and leaderboard. */
const liveSale: Prisma.ContractWhereInput = { status: "signed", signedAt: { not: null } };

/** The rep's deals signed in the last 3 days that don't have the MOD answer yet (for the pop-up). */
export async function modCallsDue(repId: string, now = new Date()) {
  const opps = await db.opportunity.findMany({
    where: { ownerId: repId, modCall: null, customer: { isTest: false }, stage: { isLost: false },
      contracts: { some: { ...liveSale, signedAt: { gte: new Date(now.getTime() - 3 * 86_400_000), lte: now } } } },
    orderBy: { updatedAt: "desc" }, take: 5,
    select: { id: true, customerId: true, customer: { select: { displayName: true } },
      contracts: { where: liveSale, orderBy: { signedAt: "desc" }, take: 1, select: { total: true } } } });
  return opps.map((o) => ({ opportunityId: o.id, customerId: o.customerId, customer: o.customer.displayName, total: o.contracts[0] ? Number(o.contracts[0].total) : null }));
}
