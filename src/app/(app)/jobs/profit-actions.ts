"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCustomer } from "@/lib/scope";
import { canEditProfit } from "@/lib/vendor-bills";
import { goodleapPlans } from "@/lib/goodleap-plans";

async function load(jobId: string) {
  const s = await getSession();
  if (!s || !canEditProfit(s.perms)) throw new Error("Your login can't change this job's costs.");
  const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, customerId: true, quoteId: true, payouts: { where: { kind: "rep" }, select: { id: true } } } });
  if (!job) throw new Error("Job not found.");
  await assertCustomer(s, job.customerId);
  return { s, job };
}
const done = (jobId: string) => { revalidatePath(`/jobs/${jobId}`); revalidatePath("/reports"); revalidatePath("/payouts"); };
const money = (v: unknown) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

/**
 * The GoodLeap (or other lender) dealer fee typed on the job page (David 2026-12-20). Saved on the quote, the same place the
 * rep's plan pick goes, so the commission page and reports use it too. plan = one of Ryze's plans; otherwise pct is typed.
 */
export async function setJobFeeAction(jobId: string, input: { plan: string | null; pct: string }): Promise<{ error?: string }> {
  try {
    const { s, job } = await load(jobId);
    if (!job.quoteId) throw new Error("This job has no quote to save the fee on.");
    if (job.payouts.length) throw new Error("The commission is already finalized with its fee. Change it on Payouts.");
    let plan: string | null = null, pct: number | null;
    if (input.plan) {
      const p = (await goodleapPlans()).find((x) => x.name === input.plan);
      if (!p) throw new Error("That plan isn't in the plan list anymore.");
      plan = p.name; pct = p.fee;
    } else if (String(input.pct ?? "").trim() === "") pct = null;
    else {
      pct = money(String(input.pct).replace("%", ""));
      if (!Number.isFinite(pct) || pct < 0 || pct > 50) throw new Error("Type the fee as a percent between 0 and 50, e.g. 9.25.");
    }
    await db.quote.update({ where: { id: job.quoteId }, data: { goodleapPlan: plan, dealerFeePercent: pct } });
    await audit(s.user.id, "job", jobId, "dealer_fee", { plan, pct });
    done(jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

/** An extra cost on the job (dump fee, equipment rental, permit, …) that the Profit card takes off. */
export async function addJobExpenseAction(jobId: string, input: { title: string; total: string; date: string }): Promise<{ error?: string }> {
  try {
    const { s } = await load(jobId);
    const title = input.title.trim().slice(0, 200);
    const total = money(input.total);
    if (!title) throw new Error("Say what the expense is for.");
    if (!Number.isFinite(total) || total === 0) throw new Error("Type the expense amount.");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? new Date(`${input.date}T12:00:00-07:00`) : new Date();
    const e = await db.jobExpense.create({ data: { jobId, title, total, date, enteredBy: s.user.name ?? null } });
    await audit(s.user.id, "job_expense", e.id, "create", { jobId, title, total });
    done(jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

export async function deleteJobExpenseAction(id: string): Promise<{ error?: string }> {
  try {
    const e = await db.jobExpense.findUnique({ where: { id }, select: { jobId: true, title: true, total: true, jobberId: true } });
    if (!e?.jobId) throw new Error("Expense not found.");
    if (e.jobberId) throw new Error("That expense came from Jobber and can't be removed here.");
    const { s } = await load(e.jobId);
    await db.jobExpense.delete({ where: { id } });
    await audit(s.user.id, "job_expense", id, "delete", { jobId: e.jobId, title: e.title, total: Number(e.total) });
    done(e.jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}
