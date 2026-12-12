/**
 * Change orders (David, 2026-12-02): the customer adds onto a project after signing. A change order lives on the
 * customer, is linked to one of their jobs, and has price book lines with prices. The customer signs it like a contract
 * (/co/<token>, on the rep's iPad or their own phone). Once it's signed AND linked to a job it is "applied":
 *   - its total is added to the job's invoice (one invoice per job) and to the job value
 *   - its products go on purchase orders (a separate draft PO when the job's POs were already made)
 *   - its lines show on the crew's work order (no prices for Field Crew), with a banner on the job and on My jobs
 *   - sub pay (install rate sheets), rep commission (10% of gross) and job profit count it
 * The crew or PM ticks "Change order work done" on the job, and the crew can't press "Job complete" until they have.
 * Payment (Claude's default, 2026-12-02, asked David): no separate deposit; it's added to the job's invoice and paid with the balance.
 */
import { randomBytes } from "node:crypto";
import type { Prisma, PricingUnit } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import type { PermissionMap } from "./permissions";
import { customerScope, ownOnly } from "./scope";
import { notify } from "./notifications";
import { statusFor } from "./invoices";
import { withNumber } from "./contracts";
import type { Dot } from "@/components/simple-list";

const r2 = (v: number) => Math.round(v * 100) / 100;
export const UNIT: Record<string, string> = { EACH: "ea", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };

export const CO_STATUS: Record<string, [string, Dot]> = {
  draft: ["Draft", "gray"], sent: ["Waiting for signature", "amber"], viewed: ["Opened", "amber"], approved: ["Signed", "green"],
  declined: ["Declined", "red"], void: ["Voided", "gray"],
};
export const CO_OPEN = ["sent", "viewed"];

type Session = { user: { id: string; role: { ownRecordsOnly: boolean } }; perms: PermissionMap };

export { canSeeChangeOrders, canEditChangeOrders, canVoidChangeOrders } from "./change-order-access";

export const changeOrderScope = (s: Session): Prisma.ChangeOrderWhereInput => (ownOnly(s) ? { customer: customerScope(s) } : {});

/** A rep opening someone else's change order gets "not found" (same rule as quotes). */
export async function ownChangeOrder(s: Session, id: string) {
  const co = await db.changeOrder.findUnique({ where: { id }, select: { customerId: true } });
  if (!co) throw new Error("Change order not found.");
  if (ownOnly(s) && !(await db.customer.count({ where: { id: co.customerId, ...customerScope(s) } }))) throw new Error("Change order not found.");
  return co;
}

/** Recomputes the stored subtotal and total from the lines. */
export async function recalcChangeOrder(id: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, include: { lines: true } });
  const subtotal = r2(co.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0));
  const discount = Math.min(Number(co.discount), subtotal);
  await db.changeOrder.update({ where: { id }, data: { subtotal, discount, total: r2(subtotal - discount) } });
}

/** Only drafts (and ones sent but not signed yet) can change; editing a sent one sends it back to draft so it's re-signed. */
export async function assertEditable(id: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, select: { status: true, number: true } });
  if (!["draft", "sent", "viewed", "declined"].includes(co.status)) throw new Error(`Change order #${co.number} is ${CO_STATUS[co.status]?.[0].toLowerCase() ?? co.status}, so it can't be changed. Void it and make a new one.`);
  if (co.status !== "draft") await db.changeOrder.update({ where: { id }, data: { status: "draft", declinedAt: null, declineReason: null } });
}

export async function addProductLine(id: string, productId: string, quantity: number) {
  await assertEditable(id);
  const p = await db.product.findUniqueOrThrow({ where: { id: productId } });
  const order = await db.changeOrderLine.count({ where: { changeOrderId: id } });
  await db.changeOrderLine.create({ data: { changeOrderId: id, productId, name: p.name, description: p.description, section: p.section, unit: p.unit,
    quantity: quantity > 0 ? quantity : 1, unitPrice: p.price, unitCost: p.materialCost.add(p.laborCost), order } });
  await recalcChangeOrder(id);
}

export async function addCustomLine(id: string, l: { name: string; quantity: number; unit: string; unitPrice: number; unitCost: number }) {
  await assertEditable(id);
  if (!l.name.trim()) throw new Error("Describe the item.");
  const order = await db.changeOrderLine.count({ where: { changeOrderId: id } });
  await db.changeOrderLine.create({ data: { changeOrderId: id, name: l.name.trim().slice(0, 200), unit: (UNIT[l.unit] ? l.unit : "EACH") as PricingUnit,
    quantity: l.quantity > 0 ? l.quantity : 1, unitPrice: Math.max(0, l.unitPrice), unitCost: Math.max(0, l.unitCost), order } });
  await recalcChangeOrder(id);
}

/** Makes the signing link and marks it sent. */
export async function sendChangeOrder(id: string, userId: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, include: { lines: { select: { id: true } } } });
  if (["approved", "void"].includes(co.status)) throw new Error(`Change order #${co.number} is already ${co.status === "void" ? "voided" : "signed"}.`);
  if (!co.lines.length) throw new Error("Add at least one item first.");
  if (!co.jobId) throw new Error("Link it to the customer's job first, so the crew sees it at the install.");
  const publicToken = co.publicToken ?? randomBytes(18).toString("base64url");
  await db.changeOrder.update({ where: { id }, data: { publicToken, status: co.status === "draft" || co.status === "declined" ? "sent" : co.status, sentAt: co.sentAt ?? new Date() } });
  if (!co.sentAt) {
    await db.activity.create({ data: { type: "change_order_sent", body: `Change order #${co.number} sent for signature`, customerId: co.customerId, jobId: co.jobId, userId } });
    await audit(userId, "change_order", id, "send");
  }
  return publicToken;
}

/** The customer signs on /co/<token>. Returns null when the link is no longer open. */
export async function signChangeOrder(token: string, sig: { name: string; signature: string; ip: string | null; agent: string | null }) {
  const co = await db.changeOrder.findUnique({ where: { publicToken: token } });
  if (!co || !CO_OPEN.includes(co.status)) return null;
  if (!sig.name.trim() || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig.signature) || sig.signature.length > 400_000) throw new Error("Please type your name and sign in the box.");
  const ok = await db.changeOrder.updateMany({ where: { id: co.id, status: { in: CO_OPEN } }, data: { status: "approved", approvedAt: new Date(),
    signerName: sig.name.trim().slice(0, 120), signature: sig.signature, signerIp: sig.ip, signerAgent: sig.agent?.slice(0, 300) ?? null } });
  if (!ok.count) return null;
  await db.activity.create({ data: { type: "change_order_signed", body: `${sig.name.trim()} signed change order #${co.number} ($${Number(co.total).toFixed(2)})`, customerId: co.customerId, jobId: co.jobId } });
  await audit(null, "change_order", co.id, "customer_signed", { name: sig.name.trim(), ip: sig.ip });
  await applyChangeOrder(co.id, null);
  return co;
}

/** The job's one invoice: the project invoice made at signing, else the newest one that isn't void. */
async function jobInvoice(jobId: string) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { quote: { select: { contract: { select: { id: true } } } } } });
  const contractId = job.quote?.contract?.id;
  // Never a Jobber invoice (history, collected in Jobber): a change order on a Jobber job gets its own RyzeOS invoice.
  const live = await db.invoice.findMany({ where: { status: { not: "void" }, jobberId: null, OR: [{ jobId }, ...(contractId ? [{ contractId }] : [])] }, orderBy: { createdAt: "asc" } });
  return live.find((i) => i.kind === "project") ?? live[live.length - 1] ?? null;
}

/**
 * Signed + linked to a job → adds it to the job (once): job value, the job's invoice, purchase orders, a note on the
 * job's timeline and a heads-up to the PM and the rep. Safe to call again.
 */
export async function applyChangeOrder(id: string, userId: string | null) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { order: "asc" } } } });
  if (co.status !== "approved" || !co.jobId || co.appliedAt) return;
  const claimed = await db.changeOrder.updateMany({ where: { id, appliedAt: null }, data: { appliedAt: new Date() } });
  if (!claimed.count) return;
  const total = Number(co.total);
  const job = await db.job.findUniqueOrThrow({ where: { id: co.jobId }, select: { id: true, number: true, customerId: true, projectManagerId: true,
    opportunity: { select: { ownerId: true } }, customer: { select: { displayName: true } } } });
  let invoiceId: string | null = null;
  if (total > 0) {
    const inv = await jobInvoice(job.id);
    if (inv) {
      const t = r2(Number(inv.total) + total), paid = Number(inv.paid);
      await db.invoice.update({ where: { id: inv.id }, data: { total: t, balance: r2(t - paid), jobId: inv.jobId ?? job.id,
        status: statusFor({ status: inv.status === "draft" ? "draft" : "sent", total: t, paid, dueAt: inv.dueAt }) } });
      invoiceId = inv.id;
      await db.activity.create({ data: { type: "invoice_updated", body: `Change order #${co.number} added $${total.toFixed(2)} to invoice #${inv.number}`, customerId: co.customerId, jobId: job.id, userId } });
    } else {
      const made = await withNumber("invoice", (number) => db.invoice.create({ data: {
        number, subject: `Job #${job.number}: change order #${co.number}`, status: "sent", kind: "project", customerId: co.customerId, jobId: job.id,
        publicToken: randomBytes(18).toString("base64url"), total, paid: 0, balance: total, issuedAt: new Date() } }));
      invoiceId = made.id;
    }
  }
  await db.job.update({ where: { id: job.id }, data: { contractValue: { increment: total } } });
  await db.changeOrder.update({ where: { id }, data: { invoiceId } });
  // The job's POs were already made: draft separate ones for just this change order's products (and base rock for them).
  const pos = await db.purchaseOrder.count({ where: { jobId: job.id, status: { not: "cancelled" } } });
  let poCount = 0;
  if (pos) {
    const { changeOrderPurchaseOrders } = await import("./purchasing");
    poCount = await changeOrderPurchaseOrders(id, userId);
  }
  const items = co.lines.map((l) => `${Number(l.quantity).toLocaleString()} ${UNIT[l.unit] ?? l.unit} ${l.name}`).join(", ");
  await db.activity.create({ data: { type: "job_note", jobId: job.id, customerId: job.customerId, userId,
    body: `📝 Change order #${co.number} signed: ${items}.${poCount ? ` ${poCount} draft purchase order${poCount === 1 ? "" : "s"} made for it.` : ""}` } });
  await audit(userId, "change_order", id, "applied", { jobId: job.id, invoiceId, total, purchaseOrders: poCount });
  const pms = job.projectManagerId ? [job.projectManagerId]
    : (await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: "production_manager" } }, select: { id: true } })).map((u) => u.id);
  await notify([...pms, job.opportunity?.ownerId ?? "", co.createdById ?? ""].filter((x) => x && x !== userId), "change_order", {
    title: `Change order #${co.number} signed`, body: `${job.customer.displayName} (job #${job.number}) added ${co.lines.length} item${co.lines.length === 1 ? "" : "s"}. It's on the work order now.`,
    url: `/jobs/${job.id}#change-orders`, tag: `co-${id}` }, { alert: "change_order", actorId: userId, own: [...pms, job.opportunity?.ownerId, co.createdById] }).catch((e) => console.error("change order push", e));
}

/** Takes an applied change order back off the job (when it's voided). Payments already on the invoice can't be more than what's left. */
async function unapplyChangeOrder(id: string, userId: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id } });
  if (!co.appliedAt || !co.jobId) return;
  const total = Number(co.total);
  const inv = co.invoiceId ? await db.invoice.findUnique({ where: { id: co.invoiceId } }) : null;
  if (inv && inv.status !== "void") {
    const t = r2(Number(inv.total) - total), paid = Number(inv.paid);
    if (paid > t + 0.005) throw new Error(`Invoice #${inv.number} already has $${paid.toFixed(2)} paid, more than it would be without this change order. Sort out the refund first.`);
    await db.invoice.update({ where: { id: inv.id }, data: t <= 0 && paid <= 0 && inv.subject?.includes("change order")
      ? { status: "void", balance: 0, total: 0, voidedAt: new Date(), voidedById: userId, voidReason: `Change order #${co.number} voided` }
      : { total: t, balance: r2(t - paid), status: statusFor({ status: inv.status, total: t, paid, dueAt: inv.dueAt }) } });
  }
  await db.job.update({ where: { id: co.jobId }, data: { contractValue: { decrement: total } } });
  await db.purchaseOrder.deleteMany({ where: { changeOrderId: id, status: "draft" } });
  await db.changeOrder.update({ where: { id }, data: { appliedAt: null, invoiceId: null } });
}

export async function voidChangeOrder(id: string, reason: string, userId: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id } });
  if (co.status === "void") return;
  const why = reason.trim().slice(0, 500);
  if (!why) throw new Error("Say why you're voiding it. It's kept in the history.");
  await unapplyChangeOrder(id, userId);
  await db.changeOrder.update({ where: { id }, data: { status: "void", voidedAt: new Date(), voidReason: why } });
  const sent = co.appliedAt ? await db.purchaseOrder.count({ where: { changeOrderId: id, status: { notIn: ["draft", "cancelled"] } } }) : 0;
  await db.activity.create({ data: { type: "change_order_void", body: `Change order #${co.number} voided: ${why}${sent ? ` (${sent} purchase order${sent === 1 ? " was" : "s were"} already sent; cancel with the vendor)` : ""}`, customerId: co.customerId, jobId: co.jobId, userId } });
  await audit(userId, "change_order", id, "void", { reason: why, wasStatus: co.status, total: Number(co.total) });
}

/** Links (or moves) it to one of the customer's jobs. A signed one is added to the job right away. */
export async function linkJob(id: string, jobId: string | null, userId: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id } });
  if (co.appliedAt && co.jobId !== jobId) throw new Error(`Change order #${co.number} is already added to its job's invoice. Void it and make a new one to move it.`);
  if (jobId && !(await db.job.count({ where: { id: jobId, customerId: co.customerId } }))) throw new Error("Pick one of this customer's jobs.");
  await db.changeOrder.update({ where: { id }, data: { jobId } });
  await audit(userId, "change_order", id, "link_job", { jobId });
  await applyChangeOrder(id, userId);
}

/** "Change order work done" on the job (crew leader or PM). */
export async function setChangeOrderDone(id: string, done: boolean, userId: string) {
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, select: { number: true, status: true, jobId: true, customerId: true, doneAt: true } });
  if (co.status !== "approved") throw new Error("Only signed change orders can be marked done.");
  if (done === !!co.doneAt) return;
  await db.changeOrder.update({ where: { id }, data: done ? { doneAt: new Date(), doneById: userId } : { doneAt: null, doneById: null } });
  if (co.jobId) await db.activity.create({ data: { type: "job_note", jobId: co.jobId, customerId: co.customerId, userId,
    body: done ? `✅ Change order #${co.number} work done` : `Change order #${co.number} marked not done` } });
}

/** Signed change orders on these jobs that count toward money (added to the job). */
export async function appliedTotals(jobIds: string[]) {
  const rows = jobIds.length ? await db.changeOrder.groupBy({ by: ["jobId"], where: { jobId: { in: jobIds }, status: "approved", appliedAt: { not: null } }, _sum: { total: true }, _count: true }) : [];
  return new Map(rows.map((r) => [r.jobId!, { total: Number(r._sum.total ?? 0), count: r._count }]));
}

/** Prisma include for a job's signed change orders with their lines (work order, sub pay, POs). */
export const appliedInclude = {
  where: { status: "approved", appliedAt: { not: null } }, orderBy: { number: "asc" as const },
  select: { id: true, number: true, title: true, notes: true, total: true, approvedAt: true, doneAt: true,
    lines: { orderBy: { order: "asc" as const }, select: { id: true, name: true, description: true, section: true, quantity: true, unit: true, unitPrice: true, productId: true,
      product: { select: { id: true, imageMime: true, category: true, vendorId: true, onPo: true, poUnit: true, poPer: true, poOp: true, poRounding: true } } } } },
} satisfies Prisma.Job$changeOrdersArgs;

/** The signed change orders the crew still has to do, for "Job complete". */
export const openChangeOrderWork = (jobId: string) => db.changeOrder.findMany({ where: { jobId, status: "approved", doneAt: null }, select: { number: true } });
