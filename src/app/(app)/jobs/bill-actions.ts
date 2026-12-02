"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCustomer } from "@/lib/scope";
import { canManageBills, deleteBillFile, matchPo } from "@/lib/vendor-bills";

export type BillInput = {
  vendorId: string | null; vendorName: string; billNumber: string; billDate: string; purchaseOrderId: string | null;
  tax: number | null; fees: number | null; total: number; notes: string;
  lines: { description: string; quantity: number; unit: string; unitPrice: number; amount: number }[];
};

async function load(id: string) {
  const s = await getSession();
  if (!s || !canManageBills(s.perms)) throw new Error("Your login can't change vendor bills.");
  const bill = await db.vendorBill.findUnique({ where: { id }, select: { id: true, jobId: true, status: true, blob: true, job: { select: { customerId: true } } } });
  if (!bill) throw new Error("Bill not found.");
  if (bill.job) await assertCustomer(s, bill.job.customerId);
  return { s, bill };
}
const money = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0; };
const done = (jobId: string | null) => { if (jobId) revalidatePath(`/jobs/${jobId}`); revalidatePath("/bills"); revalidatePath("/reports"); };

/** Save the PM's corrections, and approve the bill when asked. */
export async function saveBillAction(id: string, input: BillInput, approve: boolean): Promise<{ error?: string }> {
  try {
    const { s, bill } = await load(id);
    if (bill.status === "approved") throw new Error("This bill is already approved. Tap Change it first.");
    if (approve && !bill.jobId) throw new Error("Pick the job this bill is for first.");
    if (input.purchaseOrderId && !(await db.purchaseOrder.count({ where: { id: input.purchaseOrderId, jobId: bill.jobId ?? "-" } }))) throw new Error("That purchase order isn't on this job.");
    if (input.vendorId && !(await db.vendor.count({ where: { id: input.vendorId } }))) throw new Error("Vendor not found.");
    const lines = input.lines.filter((l) => l.description.trim()).slice(0, 200);
    const total = money(input.total);
    if (approve && !(total !== 0)) throw new Error("Enter the bill's total before approving it.");
    if (approve && !input.vendorId && !input.vendorName.trim()) throw new Error("Pick the vendor before approving.");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.billDate) ? new Date(`${input.billDate}T12:00:00-07:00`) : null;
    const lineSum = money(lines.reduce((a, l) => a + money(l.amount), 0));
    await db.$transaction([
      db.vendorBillLine.deleteMany({ where: { billId: id } }),
      db.vendorBill.update({ where: { id }, data: {
        vendorId: input.vendorId || null, vendorName: input.vendorName.trim().slice(0, 200) || null, billNumber: input.billNumber.trim().slice(0, 100) || null,
        billDate: date, purchaseOrderId: input.purchaseOrderId || null, subtotal: lines.length ? lineSum : null,
        tax: input.tax === null ? null : money(input.tax), fees: input.fees === null ? null : money(input.fees), total, notes: input.notes.trim().slice(0, 2000) || null,
        status: approve ? "approved" : bill.status === "reading" || bill.status === "failed" ? "review" : bill.status,
        ...(approve ? { approvedById: s.user.id, approvedAt: new Date() } : {}),
        lines: { create: lines.map((l, i) => ({ description: l.description.trim().slice(0, 500), quantity: money(l.quantity), unit: l.unit.trim().slice(0, 30) || null,
          unitPrice: money(l.unitPrice), amount: money(l.amount), order: i })) },
      } }),
    ]);
    await audit(s.user.id, bill.jobId ? "job" : "vendor_bill", bill.jobId ?? id, approve ? "vendor_bill_approve" : "vendor_bill_save", { id, total });
    done(bill.jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

/** Take an approved bill back to "Check it" so it can be changed (it stops counting as final). */
export async function reopenBillAction(id: string): Promise<{ error?: string }> {
  try {
    const { s, bill } = await load(id);
    await db.vendorBill.update({ where: { id }, data: { status: "review", approvedById: null, approvedAt: null } });
    await audit(s.user.id, bill.jobId ? "job" : "vendor_bill", bill.jobId ?? id, "vendor_bill_reopen", { id });
    done(bill.jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

export async function deleteBillAction(id: string): Promise<{ error?: string }> {
  try {
    const { s, bill } = await load(id);
    if (bill.status === "approved") throw new Error("Tap Change it first, then delete.");
    await db.vendorBill.delete({ where: { id } });
    await deleteBillFile(bill);
    await audit(s.user.id, bill.jobId ? "job" : "vendor_bill", bill.jobId ?? id, "vendor_bill_delete", { id });
    done(bill.jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

/** Put an emailed bill the CRM couldn't match on a job (or move it to another job). */
export async function assignBillJobAction(id: string, jobId: string): Promise<{ error?: string }> {
  try {
    const { s, bill } = await load(id);
    if (bill.status === "approved") throw new Error("Tap Change it first, then move it.");
    const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, customerId: true } });
    if (!job) throw new Error("Job not found.");
    await assertCustomer(s, job.customerId);
    const b = await db.vendorBill.findUniqueOrThrow({ where: { id }, select: { vendorId: true, total: true } });
    const purchaseOrderId = await matchPo(jobId, b.vendorId, Number(b.total), id);
    await db.vendorBill.update({ where: { id }, data: { jobId, purchaseOrderId, matchNote: "Job picked by hand" } });
    await audit(s.user.id, "job", jobId, "vendor_bill_assign", { id });
    done(bill.jobId); done(jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}
