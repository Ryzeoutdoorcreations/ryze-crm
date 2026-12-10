"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { canChangeRep, REP_ROLES } from "@/lib/reps";
import { notify } from "@/lib/notifications";

/**
 * "Sales rep" on the customer page (David 2026-12-09): give a client to a rep without booking an appointment.
 * Sets Customer.assignedToId, which is what puts the client (and their deals, quotes and invoices) in the rep's own
 * lists (see customerScope). Owners, admins, sales managers and the office only, like "Change rep" on appointments.
 * The new rep gets a 🔔 + phone alert. Appointments keep whoever is on them.
 */
export async function assignCustomerRepAction(customerId: string, repId: string | null) {
  const session = await requireAccess("customers", "edit");
  if (!canChangeRep(session.user.role.key)) return { error: "Only owners, admins, managers and the office can assign a rep." };
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { displayName: true, billingCity: true, isTest: true, assignedToId: true, assignedTo: { select: { name: true } } } });
  if (!c) return { error: "Customer not found." };
  const rep = repId ? await db.user.findFirst({ where: { id: repId, active: true, deletedAt: null, role: { key: { in: REP_ROLES } } }, select: { id: true, name: true } }) : null;
  if (repId && !rep) return { error: "That rep can't be picked." };
  if ((rep?.id ?? null) === c.assignedToId) return { ok: true };

  await db.customer.update({ where: { id: customerId }, data: { assignedToId: rep?.id ?? null } });
  await audit(session.user.id, "customer", customerId, "assign_rep", { from: c.assignedToId, to: rep?.id ?? null });
  await db.activity.create({ data: { type: "rep_assigned", customerId, userId: session.user.id,
    body: rep ? `Sales rep set to ${rep.name}${c.assignedTo ? ` (was ${c.assignedTo.name})` : ""}` : `Sales rep removed (was ${c.assignedTo?.name ?? "nobody"})` } });

  if (rep && rep.id !== session.user.id && !c.isTest) {
    const where = [c.displayName, c.billingCity].filter(Boolean).join(" · ");
    await notify([rep.id], "appointment", { title: `👤 New client for you: ${c.displayName}`, body: `You're now the sales rep for ${where}.`, url: `/customers/${customerId}`, tag: `client-${customerId}` }, { alert: "client_assigned" })
      .catch((e) => console.error("client assign alert failed", e));
  }
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
  return { ok: true };
}
