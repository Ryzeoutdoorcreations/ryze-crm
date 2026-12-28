/**
 * MOD (manager on duty) calls (David 2026-12-16): after a sale, the rep says whether they closed it with a MOD call and
 * who took the call. Saved on the deal (Opportunity.modCall / modCallById). Asked in the Sold check-in, in the pop-up after
 * a contract is signed, and on the customer page. Reports › MOD calls counts it.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { getSetting } from "./settings";

/** Roles whose people can take a MOD call: Owner, Admin and Sales Manager. */
export const MOD_ROLES = ["owner", "general_manager", "sales_manager"];

export type ModPerson = { id: string; name: string };

/** The people picked by name in Settings › Users (David 2026-12-16). [] = none picked: the role list is used. */
export async function pickedModIds(): Promise<string[]> {
  try {
    const v = JSON.parse((await getSetting("mod.managers")) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

/** Everyone who can take a MOD call, by name: the MOD managers picked in Settings › Users, or (none picked) every Owner, Admin and Sales Manager. */
export async function modPeople(): Promise<ModPerson[]> {
  const ids = await pickedModIds();
  const people = ids.length ? await db.user.findMany({ where: { id: { in: ids }, active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  if (people.length) return people;
  return db.user.findMany({
    where: { active: true, deletedAt: null, role: { key: { in: MOD_ROLES } }, email: { not: "appreview@ryzeos.net" } },
    orderBy: { name: "asc" }, select: { id: true, name: true } });
}

/** Saves the answer on the deal (it can be changed later), logs it on the customer's timeline. */
export async function saveModCall(opportunityId: string, used: boolean, byId: string | null, userId: string | null) {
  let byName: string | null = null;
  if (used) {
    if (!byId) throw new Error("Who took the MOD call?");
    // A MOD manager now, or the person already saved on this deal (they may have been taken off the list since).
    const [people, opp] = await Promise.all([modPeople(), db.opportunity.findUnique({ where: { id: opportunityId }, select: { modCallById: true } })]);
    const by = people.find((x) => x.id === byId) ?? (opp?.modCallById === byId ? await db.user.findUnique({ where: { id: byId }, select: { id: true, name: true } }) : null);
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

/**
 * The pop-up asks about every deal signed since this day until it's answered (David 2026-12-28: no more putting it off, and
 * it doesn't go away after 3 days). Older sales nobody answered aren't asked about; they stay "Not answered" in the report.
 */
export const MOD_ASK_FROM = new Date("2026-12-25T00:00:00-07:00");

/** The rep's signed deals that don't have the MOD answer yet, newest first (for the pop-up). */
export async function modCallsDue(repId: string, now = new Date()) {
  const opps = await db.opportunity.findMany({
    where: { ownerId: repId, modCall: null, customer: { isTest: false }, stage: { isLost: false },
      contracts: { some: { ...liveSale, signedAt: { gte: MOD_ASK_FROM, lte: now } } } },
    orderBy: { updatedAt: "desc" }, take: 5,
    select: { id: true, customerId: true, customer: { select: { displayName: true } },
      contracts: { where: liveSale, orderBy: { signedAt: "desc" }, take: 1, select: { total: true } } } });
  return opps.map((o) => ({ opportunityId: o.id, customerId: o.customerId, customer: o.customer.displayName, total: o.contracts[0] ? Number(o.contracts[0].total) : null }));
}
