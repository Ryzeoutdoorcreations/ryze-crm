/**
 * Sub invoices (David 2026-12-15: "for the subcontractors can we have them create and submit invoices in the app once
 * they finish the job they did").
 *  - Only subs (crew kind "subcontractor", or any crew on a pay tier) get it, from My jobs › Invoices.
 *  - It opens once their part is done: every visit of theirs on the job is done (Job complete does that), or the job is complete.
 *  - It's filled in from their own pay tier: each contract line they have a rate for × the quantity. Subs see their own
 *    pay only, never customer prices. They can't change those lines; they add extras (description, amount, photos) and a note.
 *  - The PM sees it on Payouts › Sub pay: Send back with a reason (the sub fixes and sends again) or Finalize the payout.
 *    Approved / paid come from the job's sub Payout, so there's one source of truth for money out.
 */
import { db } from "./db";
import { subRows } from "./payouts";
import type { getSession } from "./auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;
const r2 = (v: number) => Math.round(v * 100) / 100;

export type InvoiceLine = { name: string; service: string | null; quantity: number; unit: string | null; rate: number; amount: number };
export type InvoiceExtra = { description: string; amount: number; photoIds: string[] };
export type InvoiceStatus = "not_ready" | "to_send" | "submitted" | "returned" | "approved" | "paid";

export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  not_ready: "Finish the job first", to_send: "Ready to send", submitted: "Sent, waiting for review", returned: "Sent back: fix and resend",
  approved: "Approved", paid: "Paid",
};

/** The signed-in person's crew, if it's a sub that invoices. */
export async function subCrewFor(userId: string) {
  const crew = await db.crewMember.findUnique({ where: { userId }, select: { id: true, name: true, kind: true, rateSheetId: true } });
  return crew && isInvoicingCrew(crew) ? crew : null;
}
export const isInvoicingCrew = (c: { kind: string; rateSheetId: string | null }) => c.kind === "subcontractor" || !!c.rateSheetId;

/** Is this crew's work on the job done? Their visits are all done, or the whole job is complete. */
function workDone(job: { completedAt: Date | null; visits: { completedAt: Date | null }[] }) {
  return !!job.completedAt || (job.visits.length > 0 && job.visits.every((v) => v.completedAt));
}

export function invoiceStatus(done: boolean, inv: { status: string } | null, payout: { paidAt: Date | null } | null): InvoiceStatus {
  if (payout) return payout.paidAt ? "paid" : "approved";
  if (inv) return inv.status === "returned" ? "returned" : "submitted";
  return done ? "to_send" : "not_ready";
}

/** A sub's jobs (last 6 months) with where each invoice stands. Amounts are the sub's own pay. */
export async function crewInvoiceList(crewId: string) {
  const since = new Date(Date.now() - 183 * 86_400_000);
  const jobs = await db.job.findMany({
    where: { visits: { some: { assignments: { some: { crewMemberId: crewId } }, OR: [{ startAt: { gte: since } }, { startAt: null }] } } },
    orderBy: { number: "desc" }, take: 100,
    select: { id: true, number: true, title: true, completedAt: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true } },
      visits: { where: { assignments: { some: { crewMemberId: crewId } } }, select: { completedAt: true, startAt: true } },
      subInvoices: { where: { crewMemberId: crewId }, select: { status: true, total: true, submittedAt: true, reviewNote: true } },
      payouts: { where: { kind: "sub", crewMemberId: crewId }, select: { amount: true, paidAt: true, paidMethod: true } } },
  });
  return jobs.map((j) => {
    const inv = j.subInvoices[0] ?? null, payout = j.payouts[0] ?? null;
    const lastVisit = j.visits.map((v) => v.startAt).filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
    return { id: j.id, number: j.number, title: j.title, customer: j.customer.displayName, address: [j.property?.street1, j.property?.city].filter(Boolean).join(", "),
      lastVisit, status: invoiceStatus(workDone(j), inv, payout), total: inv ? Number(inv.total) : null, submittedAt: inv?.submittedAt ?? null, reviewNote: inv?.reviewNote ?? null,
      paid: payout ? { amount: Number(payout.amount), at: payout.paidAt, method: payout.paidMethod } : null };
  });
}

/** Everything the invoice screen needs for one job: the sub's rate-sheet lines, what's already been sent, and status. */
export async function invoiceDraft(s: Session, jobId: string) {
  const crew = await subCrewFor(s.user.id);
  if (!crew) return { error: "Invoices are for subcontractors. Ask the office to set your crew up as a sub." } as const;
  const job = await db.job.findFirst({
    where: { id: jobId, visits: { some: { assignments: { some: { crewMemberId: crew.id } } } } },
    select: { id: true, number: true, title: true, completedAt: true, customerId: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true } },
      visits: { where: { assignments: { some: { crewMemberId: crew.id } } }, select: { completedAt: true } },
      subInvoices: { where: { crewMemberId: crew.id } }, payouts: { where: { kind: "sub", crewMemberId: crew.id }, select: { amount: true, paidAt: true, paidMethod: true, paidRef: true, deductions: true } } },
  });
  if (!job) return { error: "You're not on this job." } as const;
  const row = (await subRows([jobId])).find((r) => r.crew.id === crew.id) ?? null;
  const lines: InvoiceLine[] = (row?.lines ?? []).map((l) => ({ name: l.name, service: l.service, quantity: l.quantity, unit: l.unit ?? null, rate: l.rate ?? 0, amount: l.expected }));
  const inv = job.subInvoices[0] ?? null, payout = job.payouts[0] ?? null;
  return {
    crew, job: { id: job.id, number: job.number, title: job.title, customerId: job.customerId, customer: job.customer.displayName, address: [job.property?.street1, job.property?.city].filter(Boolean).join(", ") },
    // Old Jobber jobs with no signed contract in RyzeOS don't show on Payouts, so they can't be invoiced here.
    supported: !!row, sheet: row?.crew.sheet ?? null, lines, lineTotal: r2(lines.reduce((t, l) => t + l.amount, 0)),
    // Deductions the PM logged against this sub (they come off when it's paid), so nothing is a surprise.
    deductions: row?.deductions ?? [],
    invoice: inv ? { status: inv.status, refNumber: inv.refNumber, note: inv.note, extras: inv.extras as unknown as InvoiceExtra[], lines: inv.lines as unknown as InvoiceLine[],
      total: Number(inv.total), submittedAt: inv.submittedAt, reviewNote: inv.reviewNote } : null,
    payout: payout ? { amount: Number(payout.amount), paidAt: payout.paidAt, paidMethod: payout.paidMethod, paidRef: payout.paidRef, deductions: Number(payout.deductions) } : null,
    status: invoiceStatus(workDone(job), inv, payout),
  } as const;
}

/** Clean the extras the sub typed: a description and an amount over $0 each, photos only from this job. */
export async function cleanExtras(jobId: string, raw: unknown): Promise<InvoiceExtra[]> {
  const list = Array.isArray(raw) ? raw.slice(0, 30) : [];
  const out: InvoiceExtra[] = [];
  for (const x of list) {
    const description = String((x as InvoiceExtra)?.description ?? "").trim().slice(0, 300);
    const amount = r2(Number(String((x as InvoiceExtra)?.amount ?? "").replace(/[$,\s]/g, "")));
    if (!description && !amount) continue;
    if (!description) throw new Error("Each extra needs a description of the work.");
    if (!(amount > 0) || amount > 100_000) throw new Error(`Enter the amount for "${description}".`);
    const ids = Array.isArray((x as InvoiceExtra)?.photoIds) ? (x as InvoiceExtra).photoIds.map(String).slice(0, 10) : [];
    out.push({ description, amount, photoIds: ids });
  }
  const all = out.flatMap((e) => e.photoIds);
  if (all.length) {
    const ok = new Set((await db.jobPhoto.findMany({ where: { id: { in: all }, jobId }, select: { id: true } })).map((p) => p.id));
    for (const e of out) e.photoIds = e.photoIds.filter((id) => ok.has(id));
  }
  return out;
}

/** Who hears about a new sub invoice: the job's PM, else every Production Manager (same as Job complete). */
export async function invoiceReviewers(jobId: string) {
  const job = await db.job.findUnique({ where: { id: jobId }, select: { projectManagerId: true } });
  if (job?.projectManagerId) return [job.projectManagerId];
  return (await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: "production_manager" } }, select: { id: true } })).map((u) => u.id);
}
