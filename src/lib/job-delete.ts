/**
 * Deleting a job for good (David, 2026-12-02): Owner, Admin and Sales Reps (their own customers' jobs).
 * A full copy goes to the audit log first. What goes with the job, and what stays on the customer, is listed on
 * the delete page before anyone confirms (see jobDeleteSummary).
 *
 * Goes:   the job, its invoices and their payments, visits on the calendar, purchase orders, rep commission and sub pay,
 *         deductions, checklist, crew check-ins, punch list, sign-offs, permits, customer updates, and a service call
 *         whose work this job is.
 * Stays:  photos and videos (on the customer's Photos tab), vendor bills (unlinked, so the cost isn't lost),
 *         change orders (marked "No job linked"), the quote, the contract, the sales deal and the customer's history.
 */
import { db } from "./db";
import { audit } from "./audit";
import { canDeleteAnyJob } from "./permissions";

export type JobDeleteSummary = Awaited<ReturnType<typeof jobDeleteSummary>>;

export async function jobDeleteSummary(jobId: string) {
  const job = await db.job.findUnique({ where: { id: jobId }, select: {
    id: true, number: true, title: true, customerId: true, contractValue: true, stage: { select: { name: true } },
    customer: { select: { id: true, displayName: true } }, serviceCall: { select: { id: true, number: true } },
    invoices: { select: { id: true, number: true, total: true, paid: true, status: true, _count: { select: { payments: true } } } },
    _count: { select: { visits: true, purchaseOrders: true, changeOrders: true, photos: true, vendorBills: true, checkIns: true, punchItems: true, permits: true, adjustments: true } },
    payouts: { select: { kind: true, amount: true } },
  } });
  if (!job) return null;
  const payments = job.invoices.reduce((n, i) => n + i._count.payments, 0);
  const paid = job.invoices.reduce((s, i) => s + Number(i.paid), 0);
  const repPay = job.payouts.filter((p) => p.kind === "rep"), subPay = job.payouts.filter((p) => p.kind !== "rep");
  return { job, payments, paid, repPay: repPay.length, subPay: subPay.length, counts: job._count };
}

/** Why a Sales Rep can't delete this job (null = they can). Owners and Admins are never blocked. */
export function repBlock(s: NonNullable<JobDeleteSummary>): string | null {
  if (s.payments > 0) return "Money has already been collected on this job, so only an owner or admin can delete it.";
  if (s.repPay + s.subPay > 0) return "Commission or sub pay was already finalized for this job, so only an owner or admin can delete it.";
  return null;
}

export function mayDeleteJob(roleKey: string, s: NonNullable<JobDeleteSummary>): { ok: true } | { ok: false; why: string } {
  if (canDeleteAnyJob(roleKey)) return { ok: true };
  if (roleKey !== "sales_rep") return { ok: false, why: "Only owners, admins and sales reps can delete jobs." };
  const why = repBlock(s);
  return why ? { ok: false, why } : { ok: true };
}

const n = (v: unknown) => Number(v ?? 0);

export async function deleteJob(jobId: string, reason: string, userId: string) {
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're deleting this job. It's kept in the history.");
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, include: {
    stage: { select: { name: true } },
    invoices: { include: { payments: true } },
    visits: { include: { assignments: { select: { crewMemberId: true } } } },
    purchaseOrders: { include: { lines: true } },
    payouts: true, adjustments: true, changeOrders: { select: { id: true, number: true, status: true, total: true } },
    serviceCall: { select: { id: true, number: true } },
    checklist: true, punchItems: true, permits: { select: { kind: true, name: true, status: true, number: true } },
  } });

  // Everything that goes, copied to the audit log so it can be looked up (or put back by hand) later.
  await audit(userId, "job", job.id, "delete", {
    reason: why, number: job.number, title: job.title, customerId: job.customerId, quoteId: job.quoteId, opportunityId: job.opportunityId,
    stage: job.stage?.name ?? null, contractValue: n(job.contractValue), startAt: job.startAt, endAt: job.endAt, completedAt: job.completedAt,
    projectManagerId: job.projectManagerId, createdAt: job.createdAt,
    invoices: job.invoices.map((i) => ({ id: i.id, number: i.number, subject: i.subject, status: i.status, kind: i.kind, contractId: i.contractId,
      total: n(i.total), paid: n(i.paid), payments: i.payments.map((p) => ({ amount: n(p.amount), method: p.method, reference: p.reference, receivedAt: p.receivedAt })) })),
    visits: job.visits.map((v) => ({ title: v.title, startAt: v.startAt, endAt: v.endAt, completedAt: v.completedAt, crew: v.assignments.map((a) => a.crewMemberId) })),
    purchaseOrders: job.purchaseOrders.map((p) => ({ number: p.number, vendorId: p.vendorId, status: p.status, sentAt: p.sentAt,
      lines: p.lines.map((l) => ({ name: l.name, quantity: n(l.quantity), unit: l.unit, unitCost: n(l.unitCost) })) })),
    payouts: job.payouts.map((p) => ({ kind: p.kind, repId: p.repId, crewMemberId: p.crewMemberId, amount: n(p.amount), expected: n(p.expected), deductions: n(p.deductions), details: p.details })),
    adjustments: job.adjustments.map((a) => ({ chargeTo: a.chargeTo, repId: a.repId, crewMemberId: a.crewMemberId, item: a.item, amount: n(a.amount), reason: a.reason, status: a.status })),
    changeOrdersUnlinked: job.changeOrders.map((c) => ({ id: c.id, number: c.number, status: c.status, total: n(c.total) })),
    serviceCall: job.serviceCall, checklist: job.checklist.map((c) => ({ stepId: c.stepId, doneAt: c.doneAt })),
    punchItems: job.punchItems.length, permits: job.permits,
  });

  const invoiceIds = job.invoices.map((i) => i.id);
  await db.$transaction([
    // Kept on the customer: photos (and punch list photos), vendor bills, GoodLeap loans.
    db.jobPhoto.updateMany({ where: { jobId: job.id }, data: { jobId: null, punchItemId: null } }),
    db.vendorBill.updateMany({ where: { jobId: job.id }, data: { jobId: null } }),
    db.financingLoan.updateMany({ where: { jobId: job.id }, data: { jobId: null } }),
    // Removed with it.
    db.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } }),
    db.invoice.deleteMany({ where: { id: { in: invoiceIds } } }),
    db.visit.deleteMany({ where: { jobId: job.id } }),
    // The rest (POs, commission and sub pay, checklist, check-ins, punch list, permits, a service call) cascade; change orders,
    // reviews and the activity history are unlinked by the database.
    db.job.delete({ where: { id: job.id } }),
  ]);

  const paid = job.invoices.reduce((s, i) => s + n(i.paid), 0);
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
  await db.activity.create({ data: { type: "job_deleted", customerId: job.customerId, opportunityId: job.opportunityId, userId,
    body: `Job #${job.number}${job.title ? ` (${job.title})` : ""} was deleted by ${user?.name ?? "someone"}`
      + `${job.invoices.length ? `, with ${job.invoices.length} invoice${job.invoices.length === 1 ? "" : "s"}${paid > 0 ? ` ($${paid.toFixed(2)} paid)` : ""}` : ""}: ${why}` } });
  return { customerId: job.customerId, number: job.number };
}
