"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession, requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer, ownJob, ownOpportunity, ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { retownQuote } from "@/lib/out-of-town";

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

/** Add a new address to a customer, or fix one they already have. "Main address" also becomes their billing address. */
export async function saveAddressAction(f: FormData) {
  const session = await requireAccess("customers", "edit");
  const customerId = String(f.get("customerId"));
  await assertCustomer(session, customerId);
  const propertyId = t(f, "propertyId");
  const back = `/customers/${customerId}`;
  const data = {
    name: t(f, "name"), street1: t(f, "street1"), street2: t(f, "street2"), city: t(f, "city"),
    state: (t(f, "state") ?? "AZ").toUpperCase(), zip: t(f, "zip"),
  };
  if (!data.street1 && !data.city) redirect(`${back}?address=${propertyId ?? "new"}&addrError=${encodeURIComponent("Type at least a street or a city.")}`);

  const before = propertyId ? await db.property.findFirst({ where: { id: propertyId, customerId } }) : null;
  if (propertyId && !before) redirect(back);
  const count = await db.property.count({ where: { customerId } });
  // The first address is always the main one, and the main one stays main until another address is made main.
  const main = count === 0 || (before ? count === 1 || before.isBilling : false) || f.get("main") === "1";
  const moved = !before || before.street1 !== data.street1 || before.city !== data.city || before.state !== data.state || before.zip !== data.zip;

  const saved = await db.$transaction(async (tx) => {
    if (main) await tx.property.updateMany({ where: { customerId, isBilling: true, ...(before ? { id: { not: before.id } } : {}) }, data: { isBilling: false } });
    const p = before
      ? await tx.property.update({ where: { id: before.id }, data: { ...data, isBilling: main,
          // A new street means the old map pin is wrong; the next map lookup finds the new one.
          ...(moved ? { latitude: null, longitude: null } : {}) } })
      : await tx.property.create({ data: { ...data, customerId, isBilling: main } });
    if (p.isBilling) await tx.customer.update({ where: { id: customerId }, data: {
      billingStreet1: data.street1, billingStreet2: data.street2, billingCity: data.city, billingState: data.state, billingZip: data.zip } });
    return p;
  });
  await audit(session.user.id, "customer", customerId, before ? "update_address" : "add_address", { propertyId: saved.id, before, after: data, main: saved.isBilling });
  revalidatePath(back);
  redirect(`${back}?edit=1&addrSaved=1#addresses`);
}

/** Remove an address nothing uses yet. Addresses on a deal, quote, job or drawing stay, so their history keeps its address. */
export async function deleteAddressAction(f: FormData) {
  const session = await requireAccess("customers", "edit");
  const customerId = String(f.get("customerId"));
  await assertCustomer(session, customerId);
  const id = String(f.get("propertyId"));
  const back = `/customers/${customerId}`;
  const p = await db.property.findFirst({ where: { id, customerId }, include: { _count: { select: { opportunities: true, quotes: true, jobs: true } } } });
  if (!p) redirect(`${back}?edit=1#addresses`);
  const drawings = await db.siteDrawing.count({ where: { propertyId: id } });
  const used = p._count.opportunities + p._count.quotes + p._count.jobs + drawings;
  if (used) redirect(`${back}?address=${id}&addrError=${encodeURIComponent("This address is on a deal, quote, job or drawing, so it can't be removed. You can still fix its spelling.")}`);
  await db.$transaction(async (tx) => {
    await tx.property.delete({ where: { id } });
    if (p.isBilling) {
      const next = await tx.property.findFirst({ where: { customerId }, orderBy: { createdAt: "asc" } });
      if (next) await tx.property.update({ where: { id: next.id }, data: { isBilling: true } });
      await tx.customer.update({ where: { id: customerId }, data: { billingStreet1: next?.street1 ?? null, billingStreet2: next?.street2 ?? null,
        billingCity: next?.city ?? null, billingState: next?.state ?? null, billingZip: next?.zip ?? null } });
    }
  });
  await audit(session.user.id, "customer", customerId, "delete_address", { property: p });
  revalidatePath(back);
  redirect(`${back}?edit=1&addrSaved=removed#addresses`);
}

/**
 * Point a deal, quote or job at one of the customer's addresses. A deal's address is where its appointments are,
 * so changing it moves the appointment's "Where" on the calendar and in reminder texts.
 */
export async function setWorkAddressAction(kind: "opportunity" | "quote" | "job", id: string, propertyId: string): Promise<{ error?: string }> {
  const session = await getSession();
  if (!session) return { error: "Sign in again." };
  const allowed = kind === "opportunity" ? can(session.perms, "pipeline", "edit") || can(session.perms, "scheduling", "edit") || can(session.perms, "customers", "edit")
    : kind === "quote" ? can(session.perms, "quotes", "edit") : can(session.perms, "production", "edit");
  if (!allowed) return { error: "You don't have access to change this." };
  if (kind === "opportunity") await ownOpportunity(session, id);
  else if (kind === "quote") await ownQuote(session, id);
  else await ownJob(session, id);
  const row = kind === "opportunity" ? await db.opportunity.findUnique({ where: { id }, select: { customerId: true, propertyId: true } })
    : kind === "quote" ? await db.quote.findUnique({ where: { id }, select: { customerId: true, propertyId: true } })
    : await db.job.findUnique({ where: { id }, select: { customerId: true, propertyId: true } });
  if (!row) return { error: "Not found." };
  const prop = await db.property.findFirst({ where: { id: propertyId, customerId: row.customerId }, select: { id: true } });
  if (!prop) return { error: "That address isn't on this customer." };
  if (kind === "opportunity") await db.opportunity.update({ where: { id }, data: { propertyId } });
  else if (kind === "quote") {
    await db.quote.update({ where: { id }, data: { propertyId } });
    // out-of-town prices follow the job address (David 2026-12-09)
    if (propertyId !== row.propertyId) await retownQuote(id).catch((e) => console.error("out-of-town re-price", e));
  }
  else await db.job.update({ where: { id }, data: { propertyId } });
  await audit(session.user.id, kind, id, "set_address", { from: row.propertyId, to: propertyId });
  revalidatePath(`/customers/${row.customerId}`);
  revalidatePath(kind === "quote" ? `/quotes/${id}` : kind === "job" ? `/jobs/${id}` : "/schedule");
  return {};
}
