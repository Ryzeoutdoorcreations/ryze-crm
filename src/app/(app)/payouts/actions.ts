"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { repPay, repRows, subRows } from "@/lib/payouts";
import { azNoon, nextPayday, paySchedule, PAID_METHODS, WEEKDAYS } from "@/lib/payday";
import { notify } from "@/lib/notifications";
import { usd } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = Number(str(f, k).replace(/[$,%\s]/g, "")); return isFinite(v) ? Math.round(v * 100) / 100 : 0; };
const day = (f: FormData, k: string) => /^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null;
const back = (tab: string, msg: string, ok = true): never => redirect(`/payouts?tab=${tab}&${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

/** The PM finalizes a rep's commission on a completed, fully collected job. */
export async function finalizeRepAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const jobId = str(f, "jobId");
  const [row] = await repRows([jobId]);
  if (!row) return back("rep", "That job has no signed contract or no sales rep.", false);
  if (row.status === "paid" || row.status === "finalized") back("rep", "This commission was already finalized.", false);
  if (row.status === "waiting") back("rep", `Not ready yet: ${row.waiting}.`, false);
  const feePct = row.paymentMethod === "financing" ? num(f, "feePct") : 0;
  const other = num(f, "other"), takeOverage = str(f, "takeOverage") === "1";
  const pay = repPay(row, feePct, takeOverage, other);
  // Paid on the next payday after today unless the PM picked another day (David 2026-12-09).
  const payDay = day(f, "payDate");
  const payDate = payDay ? azNoon(payDay) : nextPayday(await paySchedule());
  const p = await db.payout.create({ data: {
    kind: "rep", jobId, repId: row.rep.id, expected: row.commission, deductions: row.dedTotal, amount: pay.amount, note: str(f, "note") || null, finalizedById: session.user.id, payDate,
    details: { plan: str(f, "plan") || null, ratePct: row.ratePct, contractTotal: row.total, discountPct: row.discountPct, feePct, maxPct: row.maxPct, overPct: pay.overPct,
      overageTaken: takeOverage ? pay.overAmount : 0, other, deductions: row.deductions } as Prisma.InputJsonValue } });
  await audit(session.user.id, "payout", p.id, "create", { kind: "rep", jobId, amount: pay.amount });
  revalidatePath("/payouts");
  back("rep", `Commission for ${row.rep.name} on job #${row.job.number} finalized: $${pay.amount.toFixed(2)}, paid ${payDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" })}.`);
}

/** The PM checks a sub's invoice against the rate sheet and finalizes what they get paid. */
export async function finalizeSubAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const jobId = str(f, "jobId"), crewId = str(f, "crewMemberId");
  const row = (await subRows([jobId])).find((r) => r.crew.id === crewId);
  if (!row) return back("sub", "That crew isn't on this job.", false);
  if (row.status === "paid" || row.status === "finalized") back("sub", "This sub payout was already finalized.", false);
  const invoiced = str(f, "invoiced") ? num(f, "invoiced") : null;
  const amount = num(f, "amount");
  if (!(amount >= 0) || !str(f, "amount")) back("sub", "Enter the amount to pay.", false);
  const p = await db.payout.create({ data: {
    kind: "sub", jobId, crewMemberId: crewId, expected: row.expected, invoiced, deductions: row.dedTotal, amount, note: str(f, "note") || null, finalizedById: session.user.id,
    details: { sheet: row.crew.sheet, lines: row.lines, deductions: row.deductions } as Prisma.InputJsonValue } });
  await audit(session.user.id, "payout", p.id, "create", { kind: "sub", jobId, crewId, amount });
  // The sub sent their invoice in the app: it's approved now, and they hear about it.
  const inv = await db.subInvoice.findUnique({ where: { jobId_crewMemberId: { jobId, crewMemberId: crewId } }, select: { id: true } });
  if (inv) await db.subInvoice.update({ where: { id: inv.id }, data: { status: "submitted", reviewedAt: new Date(), reviewedById: session.user.id, reviewNote: null } });
  await tellSub(crewId, { title: `🧾 Invoice approved: ${usd(amount, 2)}`, body: `Job #${row.job.number} · ${row.job.customer}.${row.dedTotal > 0 ? ` ${usd(row.dedTotal, 2)} in deductions came off.` : ""}`, url: `/crew/invoices/${jobId}`, tag: `sub-invoice-${jobId}-${crewId}` });
  revalidatePath("/payouts"); revalidatePath("/crew/invoices");
  back("sub", `${row.crew.name} on job #${row.job.number} finalized: $${amount.toFixed(2)}.`);
}

/** Undo a finalized payout entered by mistake. */
export async function reopenPayoutAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  if (p.paidAt) back(p.kind, "This one is already marked paid. Tap Undo paid first if that was a mistake.", false);
  await db.payout.delete({ where: { id: p.id } });
  await audit(session.user.id, "payout", p.id, "delete", { kind: p.kind, jobId: p.jobId, amount: Number(p.amount) });
  revalidatePath("/payouts");
  back(p.kind, "Reopened. It's back on the list to finalize.");
}

/** The money went out: record the date, how it was paid and an optional check / reference number, and tell the rep. */
export async function markPaidAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") }, include: { job: { select: { number: true, customer: { select: { displayName: true } } } } } });
  if (p.paidAt) back(p.kind, "Already marked paid.", false);
  const method = (PAID_METHODS as readonly string[]).includes(str(f, "method")) ? str(f, "method") : "Other";
  const paidDay = day(f, "paidOn");
  const paidAt = paidDay ? azNoon(paidDay) : new Date();
  await db.payout.update({ where: { id: p.id }, data: { paidAt, paidMethod: method, paidRef: str(f, "ref").slice(0, 80) || null, paidById: session.user.id } });
  await audit(session.user.id, "payout", p.id, "paid", { kind: p.kind, jobId: p.jobId, amount: Number(p.amount), method });
  if (p.kind === "rep" && p.repId) await notify([p.repId], "payment", {
    title: `💵 Commission paid: ${usd(p.amount, 2)}`, body: `Job #${p.job.number} · ${p.job.customer.displayName}. Paid by ${method.toLowerCase()}${str(f, "ref") ? ` (${str(f, "ref")})` : ""}.`,
    url: "/my-commissions", tag: `payout-${p.id}` }, { alert: "commission_paid" }).catch((e) => console.error("paid alert failed", e));
  if (p.kind === "sub" && p.crewMemberId) await tellSub(p.crewMemberId, { title: `💵 You've been paid: ${usd(p.amount, 2)}`,
    body: `Job #${p.job.number} · ${p.job.customer.displayName}. Paid by ${method.toLowerCase()}${str(f, "ref") ? ` (${str(f, "ref")})` : ""}.`, url: `/crew/invoices/${p.jobId}`, tag: `payout-${p.id}` });
  revalidatePath("/payouts"); revalidatePath("/my-commissions"); revalidatePath("/crew/invoices");
  back(p.kind, `Marked paid: ${usd(p.amount, 2)} on job #${p.job.number}.`);
}

/** Marked paid by mistake: back to Finalized. */
export async function undoPaidAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  await db.payout.update({ where: { id: p.id }, data: { paidAt: null, paidMethod: null, paidRef: null, paidById: null } });
  await audit(session.user.id, "payout", p.id, "unpaid", { kind: p.kind, jobId: p.jobId });
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back(p.kind, "Back to Finalized (not paid yet).");
}

/** Move a finalized commission to another payday. */
export async function setPayDateAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  const d = day(f, "payDate");
  if (!d) back(p.kind, "Pick a date.", false);
  await db.payout.update({ where: { id: p.id }, data: { payDate: azNoon(d!) } });
  await audit(session.user.id, "payout", p.id, "pay_date", { payDate: d });
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back(p.kind, "Pay date changed.");
}

/** Commission % and the discount + fee cap (Settings), from the top of the page. */
export async function saveCommissionRulesAction(f: FormData) {
  const session = await requireAccess("commissions", "approve");
  const { setSetting } = await import("@/lib/settings");
  const rate = num(f, "ratePercent"), cap = num(f, "maxConcessionPercent");
  if (rate < 0 || rate > 100 || cap < 0 || cap > 100) back("rep", "Percentages have to be between 0 and 100.", false);
  await setSetting("commissions.ratePercent", rate, session.user.id);
  await setSetting("commissions.maxConcessionPercent", cap, session.user.id);
  if (f.has("dealerFees")) await setSetting("goodleap.dealerFees", str(f, "dealerFees"), session.user.id);
  if (f.has("payWeekday")) {
    const wd = Math.round(num(f, "payWeekday")), freq = str(f, "payFrequency") === "biweekly" ? "biweekly" : "weekly", anchor = day(f, "payAnchor");
    if (!(wd >= 0 && wd <= 6)) back("rep", "Pick a payday.", false);
    if (freq === "biweekly") {
      if (!anchor) back("rep", "For every other week, enter one recent payday so RyzeOS knows which weeks.", false);
      if (new Date(`${anchor}T12:00:00Z`).getUTCDay() !== wd) back("rep", `That date isn't a ${WEEKDAYS[wd]}. Enter a recent ${WEEKDAYS[wd]} payday.`, false);
      await setSetting("commissions.payAnchor", anchor!, session.user.id);
    }
    await setSetting("commissions.payWeekday", wd, session.user.id);
    await setSetting("commissions.payFrequency", freq, session.user.id);
  }
  await audit(session.user.id, "setting", "commissions", "update", { rate, cap });
  revalidatePath("/payouts");
  back("rep", "Commission rules saved.");
}

/** A phone notification to the sub (their crew's login), if they have one. */
async function tellSub(crewId: string, payload: { title: string; body: string; url: string; tag: string }) {
  const crew = await db.crewMember.findUnique({ where: { id: crewId }, select: { userId: true } });
  if (crew?.userId) await notify([crew.userId], "sub_invoice", payload, { alert: "sub_invoice_update" }).catch((e) => console.error("sub alert failed", e));
}

/** The PM sends a sub's invoice back to fix (wrong amount, missing photo…). The sub gets the reason and can resend. */
export async function sendBackSubInvoiceAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const inv = await db.subInvoice.findUnique({ where: { id: str(f, "id") }, include: { job: { select: { number: true, customer: { select: { displayName: true } } } } } });
  if (!inv) return back("sub", "That invoice is gone.", false);
  const reason = str(f, "reason").slice(0, 500);
  if (!reason) back("sub", "Say what they need to fix.", false);
  if (await db.payout.findFirst({ where: { kind: "sub", jobId: inv.jobId, crewMemberId: inv.crewMemberId } })) back("sub", "This one is already finalized. Reopen it first.", false);
  await db.subInvoice.update({ where: { id: inv.id }, data: { status: "returned", reviewNote: reason, reviewedAt: new Date(), reviewedById: session.user.id } });
  await audit(session.user.id, "job", inv.jobId, "sub_invoice_return", { id: inv.id, reason });
  await tellSub(inv.crewMemberId, { title: "🧾 Your invoice needs a fix", body: `Job #${inv.job.number} · ${inv.job.customer.displayName}: ${reason}`, url: `/crew/invoices/${inv.jobId}`, tag: `sub-invoice-${inv.id}` });
  revalidatePath("/payouts"); revalidatePath("/crew/invoices");
  back("sub", `Sent back to fix. They got a notification.`);
}
