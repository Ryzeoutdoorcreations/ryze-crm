import type { PrismaClient } from "@prisma/client";

/**
 * Deleting a rep used to clear them off signed deals that weren't won yet, so the sale had no rep. This puts a deleted rep
 * back on a signed deal nobody owns, when the records show it was theirs: they ran its last sales appointment, or (with no
 * ran appointment) they made its contract or quote, and the contract was signed before they were deleted. A deal somebody
 * owns is never touched. Returns the deals it changed. Run once from prisma/seed.ts.
 */
export async function restoreDeletedRepSales(db: PrismaClient) {
  const deals = await db.opportunity.findMany({
    where: { ownerId: null, customer: { isTest: false }, contracts: { some: { status: "signed" } } },
    select: { id: true, contracts: { where: { status: "signed" }, orderBy: { signedAt: "desc" }, take: 1, select: { signedAt: true, createdById: true, quote: { select: { createdById: true } } } },
      appointments: { where: { type: "sales", status: "ran", assignedToId: { not: null } }, orderBy: { startAt: "desc" }, take: 1, select: { assignedToId: true } } } });
  const changed: { dealId: string; repId: string }[] = [];
  for (const d of deals) {
    const c = d.contracts[0], ran = d.appointments[0]?.assignedToId;
    const ids = ran ? [ran] : [c.createdById, c.quote.createdById].filter((x): x is string => !!x);
    const gone = await db.user.findMany({ where: { id: { in: ids }, deletedAt: { not: null, gte: c.signedAt ?? undefined }, role: { key: { in: ["sales_rep", "sales_manager", "owner", "general_manager"] } } }, select: { id: true } });
    const repId = ids.find((id) => gone.some((u) => u.id === id));
    if (!repId) continue;
    const done = await db.opportunity.updateMany({ where: { id: d.id, ownerId: null }, data: { ownerId: repId } });
    if (!done.count) continue;
    await db.auditLog.create({ data: { entity: "opportunity", entityId: d.id, action: "restore_deleted_rep", changes: { repId } } });
    changed.push({ dealId: d.id, repId });
  }
  return changed;
}
