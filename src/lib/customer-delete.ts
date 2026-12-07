/**
 * Deleting a customer for good, and archiving one (David, 2026-12-07): Owner and Admin delete; archive also for anyone who
 * can delete customers on their role (Office Staff by default). There is no "super admin" role in RyzeOS.
 *
 * Delete is blocked once real money is on the customer: a recorded payment, an online card payment, finalized commission
 * or sub pay, or a GoodLeap loan application. Those customers can be archived instead (hidden, nothing lost).
 *
 * Goes:   the customer, their addresses, sales deals, appointments (and confirmations, no-sale reports), quotes, contracts,
 *         jobs (visits, purchase orders, checklist, punch list, permits, change orders), invoices with no money on them,
 *         service calls, site drawings and 3D designs, pergola installs, tasks, notes and activity, photos and videos,
 *         saved cards, automatic message history and review requests.
 * Stays:  text messages (kept in Texts under the phone number, unlinked), Google reviews, Siro call recordings,
 *         vendor bills (unlinked from the job so the cost isn't lost) and old Jobber files.
 * A copy of the customer and a summary of everything removed goes to the audit log first (entity customer, action delete).
 */
import { db } from "./db";
import { audit } from "./audit";
import { deleteParts } from "./photos";
import { can, type PermissionMap } from "./permissions";

/** Delete a customer for good: Owner and Admin only. */
export const canDeleteCustomer = (roleKey: string | null | undefined) => roleKey === "owner" || roleKey === "general_manager";
/** Archive or unarchive: Owner, Admin, or a role with customer Delete permission (Office Staff by default). */
export const canArchiveCustomer = (roleKey: string | null | undefined, perms: PermissionMap) => canDeleteCustomer(roleKey) || can(perms, "customers", "delete");

const n = (v: unknown) => Number(v ?? 0);
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export type CustomerDeleteSummary = NonNullable<Awaited<ReturnType<typeof customerDeleteSummary>>>;

export async function customerDeleteSummary(customerId: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: {
    id: true, displayName: true, archived: true, isTest: true, jobberId: true, email: true, phone: true, billingCity: true,
    invoices: { select: { id: true, number: true, total: true, paid: true, status: true, _count: { select: { payments: true } } } },
    jobs: { select: { id: true, number: true, _count: { select: { payouts: true, visits: true, purchaseOrders: true } } } },
    _count: { select: { properties: true, opportunities: true, quotes: true, contracts: true, appointments: true, tasks: true, serviceCalls: true,
      texts: true, photos: true, changeOrders: true, siteDrawings: true, pergolaInstalls: true, activities: true, reviews: true } },
  } });
  if (!c) return null;
  const invoiceIds = c.invoices.map((i) => i.id);
  const [online, loans, signed, upcoming, recordings] = await Promise.all([
    invoiceIds.length ? db.onlinePayment.count({ where: { invoiceId: { in: invoiceIds } } }) : 0,
    db.financingLoan.count({ where: { customerId, goodleapLoanId: { not: null } } }),
    db.contract.count({ where: { customerId, status: "signed" } }),
    db.appointment.count({ where: { customerId, startAt: { gte: new Date() }, status: { in: ["scheduled", "confirmed"] } } }),
    db.callRecording.count({ where: { customerId } }),
  ]);
  const payments = c.invoices.reduce((s, i) => s + i._count.payments, 0);
  const paid = c.invoices.reduce((s, i) => s + n(i.paid), 0);
  const payouts = c.jobs.reduce((s, j) => s + j._count.payouts, 0);
  const visits = c.jobs.reduce((s, j) => s + j._count.visits, 0);
  const purchaseOrders = c.jobs.reduce((s, j) => s + j._count.purchaseOrders, 0);
  return { c, counts: c._count, payments, paid, online, loans, payouts, signed, upcoming, visits, purchaseOrders, recordings };
}

/** Why this customer can't be deleted (null = it can). Archive is always allowed. */
export function deleteBlock(s: CustomerDeleteSummary): string | null {
  if (s.payments > 0) return `${plural(s.payments, "payment")} ${s.payments === 1 ? "is" : "are"} recorded on their invoices, so deleting them would erase money from the books. Archive them instead, or remove the payments from the invoice first if they were a mistake.`;
  if (s.paid > 0) return "Their invoices show money collected, so deleting them would erase it from the books. Archive them instead.";
  if (s.online > 0) return "They paid online by card, so deleting them would erase money from the books. Archive them instead.";
  if (s.payouts > 0) return "Commission or sub pay was already finalized on their job. Archive them instead.";
  if (s.loans > 0) return "They have a GoodLeap loan application on file. Archive them instead.";
  return null;
}

/** What goes, in plain words, for the confirm page. */
export function deleteGoes(s: CustomerDeleteSummary, seeMoney: boolean): string[] {
  const { counts: k, c } = s;
  return [
    k.appointments > 0 && `${plural(k.appointments, "appointment")}${s.upcoming ? ` (${s.upcoming} still coming up, they come off the calendar)` : ""}`,
    k.opportunities > 0 && `${plural(k.opportunities, "sales deal")} in the pipeline`,
    k.quotes > 0 && plural(k.quotes, "quote"),
    k.contracts > 0 && `${plural(k.contracts, "contract")}${s.signed ? ` (${s.signed} signed)` : ""}`,
    c.jobs.length > 0 && `${plural(c.jobs.length, "job")} (${c.jobs.map((j) => `#${j.number}`).join(", ")})${s.visits ? `, ${plural(s.visits, "visit")} on the calendar` : ""}${s.purchaseOrders ? `, ${plural(s.purchaseOrders, "purchase order")}` : ""}`,
    c.invoices.length > 0 && `${plural(c.invoices.length, "invoice")} (${c.invoices.map((i) => `#${i.number}`).join(", ")})${seeMoney ? `, ${usd(c.invoices.reduce((t, i) => t + n(i.total), 0))} billed${s.paid > 0 ? `, ${usd(s.paid)} paid` : ", nothing paid"}` : ""}`,
    k.changeOrders > 0 && plural(k.changeOrders, "change order"),
    k.serviceCalls > 0 && plural(k.serviceCalls, "service call"),
    k.siteDrawings > 0 && `${plural(k.siteDrawings, "site drawing")} and their 3D designs`,
    k.pergolaInstalls > 0 && `${plural(k.pergolaInstalls, "pergola install")} on the install board`,
    k.photos > 0 && plural(k.photos, "photo or video", "photos and videos"),
    k.tasks > 0 && plural(k.tasks, "task"),
    k.properties > 0 && plural(k.properties, "address", "addresses"),
    `Their notes and activity history${k.activities ? ` (${k.activities})` : ""}`,
  ].filter(Boolean) as string[];
}

export function deleteStays(s: CustomerDeleteSummary): string[] {
  return [
    s.counts.texts > 0 && `Text messages (${s.counts.texts}) stay in Texts under their phone number`,
    s.counts.reviews > 0 && `Google reviews (${s.counts.reviews}) stay`,
    s.recordings > 0 && `Siro recordings (${s.recordings}) stay`,
    "Vendor bills stay, so the cost isn't lost, just not linked to a job",
    "A copy of the customer and a list of everything removed is kept in the history (audit log)",
  ].filter(Boolean) as string[];
}

/** Jobber client ids of customers someone deleted, so a later Jobber migration run doesn't bring them back. */
let deletedCache: { at: number; ids: Promise<Set<string>> } | null = null;
export function deletedJobberClientIds(): Promise<Set<string>> {
  if (deletedCache && Date.now() - deletedCache.at < 60_000) return deletedCache.ids;
  const ids = db.auditLog.findMany({ where: { entity: "customer", action: "delete" }, select: { changes: true } })
    .then((rows) => new Set(rows.map((r) => (r.changes as { jobberId?: string | null } | null)?.jobberId).filter((x): x is string => !!x)));
  deletedCache = { at: Date.now(), ids };
  return ids;
}

export async function deleteCustomer(customerId: string, reason: string, userId: string) {
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're deleting this customer. It's kept in the history.");
  const s = await customerDeleteSummary(customerId);
  if (!s) throw new Error("That customer is already gone.");
  const block = deleteBlock(s);
  if (block) throw new Error(block);

  const where = { customerId };
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: {
    properties: { select: { street1: true, city: true, state: true, zip: true } },
    opportunities: { select: { id: true, title: true, value: true, ownerId: true, setterId: true, createdAt: true, stage: { select: { name: true } } } },
    appointments: { select: { id: true, type: true, status: true, startAt: true, assignedToId: true } },
    quotes: { select: { id: true, number: true, title: true, status: true, total: true } },
    contracts: { select: { id: true, number: true, title: true, status: true, total: true, signedAt: true } },
    jobs: { select: { id: true, number: true, title: true, contractValue: true, stage: { select: { name: true } } } },
    invoices: { select: { id: true, number: true, status: true, total: true } },
    serviceCalls: { select: { id: true, number: true, status: true } },
    tasks: { select: { title: true, dueAt: true } },
    photos: { select: { id: true, chunks: true } },
    activities: { where: { type: { in: ["note", "call", "text", "email"] } }, orderBy: { occurredAt: "asc" }, take: 200, select: { type: true, body: true, occurredAt: true, userId: true } },
  } });

  // Everything that goes, copied to the audit log so it can be looked up (or typed back in by hand) later.
  await audit(userId, "customer", c.id, "delete", {
    reason: why, displayName: c.displayName, firstName: c.firstName, lastName: c.lastName, companyName: c.companyName, email: c.email, phone: c.phone,
    billing: [c.billingStreet1, c.billingStreet2, c.billingCity, c.billingState, c.billingZip].filter(Boolean).join(", "),
    tags: c.tags, notes: c.notes, leadSourceId: c.leadSourceId, assignedToId: c.assignedToId, jobberId: c.jobberId, archived: c.archived,
    isTest: c.isTest, createdAt: c.createdAt, properties: c.properties,
    deals: c.opportunities.map((o) => ({ title: o.title, stage: o.stage.name, value: n(o.value), ownerId: o.ownerId, setterId: o.setterId, createdAt: o.createdAt })),
    appointments: c.appointments.map((a) => ({ type: a.type, status: a.status, startAt: a.startAt, repId: a.assignedToId })),
    quotes: c.quotes.map((q) => ({ number: q.number, title: q.title, status: q.status, total: n(q.total) })),
    contracts: c.contracts.map((k) => ({ number: k.number, title: k.title, status: k.status, total: n(k.total), signedAt: k.signedAt })),
    jobs: c.jobs.map((j) => ({ number: j.number, title: j.title, stage: j.stage?.name ?? null, contractValue: n(j.contractValue) })),
    invoices: c.invoices.map((i) => ({ number: i.number, status: i.status, total: n(i.total) })),
    serviceCalls: c.serviceCalls.map((sc) => ({ number: sc.number, status: sc.status })),
    tasks: c.tasks, photos: c.photos.length, notes_and_calls: c.activities,
  });

  const quoteIds = c.quotes.map((q) => q.id), jobIds = c.jobs.map((j) => j.id), oppIds = c.opportunities.map((o) => o.id);
  const invoiceIds = c.invoices.map((i) => i.id), apptIds = c.appointments.map((a) => a.id);
  await db.$transaction(async (tx) => {
    const drawingIds = (await tx.siteDrawing.findMany({ where, select: { id: true } })).map((d) => d.id);
    // Kept, just unlinked.
    await tx.vendorBill.updateMany({ where: { jobId: { in: jobIds } }, data: { jobId: null } });
    await tx.callRecording.updateMany({ where: { OR: [where, { appointmentId: { in: apptIds } }, { opportunityId: { in: oppIds } }] }, data: { customerId: null, appointmentId: null, opportunityId: null } });
    await tx.customer.updateMany({ where: { referredById: customerId }, data: { referredById: null } });
    // Duplicates that were merged into this customer stay hidden as archived records instead of pointing at nothing.
    await tx.customer.updateMany({ where: { mergedIntoId: customerId }, data: { mergedIntoId: null, archived: true } });
    // Removed with it.
    await tx.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await tx.onlinePayment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await tx.onlinePayLink.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await tx.stripeCheckout.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
    await tx.savedCard.deleteMany({ where });
    await tx.cardDecline.deleteMany({ where });
    await tx.changeOrder.updateMany({ where, data: { invoiceId: null } });
    await tx.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
    await tx.visit.deleteMany({ where: { jobId: { in: jobIds } } });
    await tx.activity.deleteMany({ where: { OR: [where, { jobId: { in: jobIds } }, { opportunityId: { in: oppIds } }] } });
    await tx.changeOrder.deleteMany({ where });
    await tx.serviceCall.deleteMany({ where });
    await tx.financingLoan.deleteMany({ where: { OR: [where, { quoteId: { in: quoteIds } }] } });
    await tx.pergolaInstall.deleteMany({ where });
    await tx.job.deleteMany({ where: { id: { in: jobIds } } });
    await tx.contract.deleteMany({ where });
    await tx.appointment.deleteMany({ where });
    await tx.task.deleteMany({ where });
    await tx.pergolaDraft.deleteMany({ where: { OR: [where, { quoteId: { in: quoteIds } }, { drawingId: { in: drawingIds } }] } });
    await tx.siteDrawing.deleteMany({ where });
    await tx.quote.deleteMany({ where: { id: { in: quoteIds } } });
    await tx.opportunity.deleteMany({ where: { id: { in: oppIds } } });
    await tx.property.deleteMany({ where });
    // Photos, photo share link, automatic message history, review requests and pergola installs cascade; texts, reviews and
    // Jobber files are unlinked by the database.
    await tx.customer.delete({ where: { id: customerId } });
  }, { timeout: 60_000, maxWait: 10_000 });

  deletedCache = null;
  // The photo and video files themselves (the rows went with the customer).
  for (const p of c.photos) await deleteParts(p.id, p.chunks).catch(() => {});
  return { name: c.displayName };
}

/** Archive (hide from the customer list) or bring back. Nothing is removed. */
export async function setCustomerArchived(customerId: string, archived: boolean, userId: string) {
  const c = await db.customer.update({ where: { id: customerId }, data: { archived }, select: { id: true, displayName: true } });
  await audit(userId, "customer", c.id, archived ? "archive" : "unarchive");
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
  await db.activity.create({ data: { type: archived ? "customer_archived" : "customer_unarchived", customerId: c.id, userId, body: `${archived ? "Archived" : "Unarchived"} by ${user?.name ?? "someone"}` } });
  return c;
}
