"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { repPay, repRows, subRows } from "@/lib/payouts";
import { isDuplicate, recheckBlock, recheckMonth } from "@/lib/commission-months";
import { isMonth, monthLabel, parseTiers } from "@/lib/commission-tiers";
import { azDay, azNoon, nextPayday, trueUpPayday, paydayFor, paySchedule, PAID_METHODS, WEEKDAYS } from "@/lib/payday";
import { notify } from "@/lib/notifications";
import { usd } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = Number(str(f, k).replace(/[$,%\s]/g, "")); return isFinite(v) ? Math.round(v * 100) / 100 : 0; };
const day = (f: FormData, k: string) => /^\d{4}-\d{2}-\d{2}$/.test(str(f, k)) ? str(f, k) : null;
/** Which tab a payout is on. */
const tabOf = (kind: string) => (kind === "rep_trueup" ? "trueup" : kind);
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
  // Paid on the next payday whose cutoff it made, unless the PM picked another day (David 2026-12-09, cutoff 2026-12-30).
  const payDay = day(f, "payDate"), { getSetting } = await import("@/lib/settings");
  const payDate = payDay ? azNoon(payDay) : paydayFor(await paySchedule(), await getSetting("commissions.cutoffDays"), row.earnedAt);
  const p = await db.payout.create({ data: {
    kind: "rep", jobId, repId: row.rep.id, expected: row.commission, deductions: row.dedTotal, amount: pay.amount, note: str(f, "note") || null, finalizedById: session.user.id, payDate,
    details: { plan: str(f, "plan") || null, ratePct: row.ratePct, contractTotal: row.total, soldMonth: row.soldMonth, tiered: !!row.trueUp, monthLocked: !!row.trueUp?.lock, discountPct: row.discountPct, feePct, maxPct: row.maxPct, overPct: pay.overPct,
      overageTaken: takeOverage ? pay.overAmount : 0, other, deductions: row.deductions } as Prisma.InputJsonValue } });
  await audit(session.user.id, "payout", p.id, "create", { kind: "rep", jobId, amount: pay.amount });
  revalidatePath("/payouts");
  back("rep", `Commission for ${row.rep.name} on job #${row.job.number} finalized: $${pay.amount.toFixed(2)}, paid ${payDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" })}.`);
}

/** Every true-up a rep is owed for one sold month, finalized together for the next payday (or the day picked). No cutoff: they come due when the month locks. */
export async function finalizeTrueUpsAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const userId = str(f, "userId"), month = str(f, "month"), payDay = day(f, "payDate");
  if (!isMonth(month)) return back("trueup", "Pick a month.", false);
  const rows = (await repRows()).filter((r) => r.trueUp?.state === "owed" && r.trueUp.payeeId === userId && r.soldMonth === month);
  if (!rows.length) return back("trueup", "Nothing left to finalize there.", false);
  const payday = payDay ? azNoon(payDay) : nextPayday(await paySchedule());
  const days = new Set<string>();
  let total = 0, made = 0;
  for (const r of rows) {
    const t = r.trueUp!, payDate = trueUpPayday(payday, r.payout);
    try {
      const p = await db.payout.create({ data: { kind: "rep_trueup", jobId: r.job.id, repId: userId, expected: t.gross, deductions: t.carried, amount: t.amount, finalizedById: session.user.id, payDate,
        details: { soldMonth: month, monthLocked: true, sales: t.lock!.sales, sits: t.lock!.sits, fromPct: r.ratePct, toPct: t.lock!.ratePct, basePayoutId: r.payout!.id } as Prisma.InputJsonValue } });
      await audit(session.user.id, "payout", p.id, "create", { kind: "rep_trueup", jobId: r.job.id, month, amount: t.amount });
      total += t.amount; made++; days.add(azDay(payDate));
    } catch (e) { if (!isDuplicate(e)) throw e; } // tapped twice: the first tap already made it
  }
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back("trueup", `${made} true-up${made === 1 ? "" : "s"} finalized for ${monthLabel(month)}: ${usd(total, 2)}${days.size ? `, payday ${[...days].sort().map((d) => azNoon(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" })).join(" and ")}` : ""}.`);
}

/** Count a finished month again (an appointment was marked a no-show late, a sale was voided...). Blocked once money was finalized at its rate. */
export async function recheckMonthAction(f: FormData) {
  const session = await requireAccess("commissions", "approve");
  const userId = str(f, "userId"), month = str(f, "month");
  const why = isMonth(month) ? await recheckBlock(userId, month) : "Pick a month.";
  if (why) back("trueup", why, false);
  const n = await recheckMonth(userId, month, session.user.id);
  await audit(session.user.id, "commission_month", `${userId}|${month}`, "recheck", n);
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back("trueup", `Counted again: ${n.sales} sold of ${n.sits}, so ${monthLabel(month)} pays ${n.ratePct}%.`);
}

/** The day each rep signed the commission addendum on paper. Blank = the day they e-signed it in RyzeOS, if they did. */
export async function saveAddendumDatesAction(f: FormData) {
  const session = await requireAccess("commissions", "approve");
  const today = azDay(new Date()), saved: Record<string, string | null> = {};
  for (const key of f.keys()) {
    if (!key.startsWith("signed_")) continue;
    const userId = key.slice(7), d = day(f, key);
    if (d && d > today) back("trueup", "A signed date can't be in the future.", false);
    const old = await db.commissionAddendum.findUnique({ where: { userId } });
    if ((old?.signedOn ?? null) === d) continue;
    if (d) await db.commissionAddendum.upsert({ where: { userId }, update: { signedOn: d, setById: session.user.id }, create: { userId, signedOn: d, setById: session.user.id } });
    else await db.commissionAddendum.delete({ where: { userId } });
    saved[userId] = d;
  }
  if (Object.keys(saved).length) await audit(session.user.id, "setting", "commission_addendum", "update", saved);
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back("trueup", "Signed dates saved.");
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
  if (p.paidAt) back(tabOf(p.kind), "This one is already marked paid. Tap Undo paid first if that was a mistake.", false);
  if (p.kind === "rep" && await db.payout.count({ where: { jobId: p.jobId, kind: "rep_trueup" } })) back("rep", "This job's true-up is finalized too. Reopen the true-up first (True-ups tab).", false);
  await db.payout.delete({ where: { id: p.id } });
  await audit(session.user.id, "payout", p.id, "delete", { kind: p.kind, jobId: p.jobId, amount: Number(p.amount) });
  revalidatePath("/payouts");
  back(tabOf(p.kind), "Reopened. It's back on the list to finalize.");
}

/** The money went out: record the date, how it was paid and an optional check / reference number, and tell the rep. */
export async function markPaidAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") }, include: { job: { select: { number: true, customer: { select: { displayName: true } } } } } });
  if (p.paidAt) back(tabOf(p.kind), "Already marked paid.", false);
  const method = (PAID_METHODS as readonly string[]).includes(str(f, "method")) ? str(f, "method") : "Other";
  const paidDay = day(f, "paidOn");
  const paidAt = paidDay ? azNoon(paidDay) : new Date();
  await db.payout.update({ where: { id: p.id }, data: { paidAt, paidMethod: method, paidRef: str(f, "ref").slice(0, 80) || null, paidById: session.user.id } });
  await audit(session.user.id, "payout", p.id, "paid", { kind: p.kind, jobId: p.jobId, amount: Number(p.amount), method });
  if (p.kind !== "sub" && p.repId) await notify([p.repId], "payment", {
    title: `💵 ${p.kind === "rep_trueup" ? "True-up" : "Commission"} paid: ${usd(p.amount, 2)}`, body: `Job #${p.job.number} · ${p.job.customer.displayName}. Paid by ${method.toLowerCase()}${str(f, "ref") ? ` (${str(f, "ref")})` : ""}.`,
    url: "/my-commissions", tag: `payout-${p.id}` }, { alert: "commission_paid" }).catch((e) => console.error("paid alert failed", e));
  if (p.kind === "sub" && p.crewMemberId) await tellSub(p.crewMemberId, { title: `💵 You've been paid: ${usd(p.amount, 2)}`,
    body: `Job #${p.job.number} · ${p.job.customer.displayName}. Paid by ${method.toLowerCase()}${str(f, "ref") ? ` (${str(f, "ref")})` : ""}.`, url: `/crew/invoices/${p.jobId}`, tag: `payout-${p.id}` });
  revalidatePath("/payouts"); revalidatePath("/my-commissions"); revalidatePath("/crew/invoices");
  back(tabOf(p.kind), `Marked paid: ${usd(p.amount, 2)} on job #${p.job.number}.`);
}

/** Marked paid by mistake: back to Finalized. */
export async function undoPaidAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  await db.payout.update({ where: { id: p.id }, data: { paidAt: null, paidMethod: null, paidRef: null, paidById: null } });
  await audit(session.user.id, "payout", p.id, "unpaid", { kind: p.kind, jobId: p.jobId });
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back(tabOf(p.kind), "Back to Finalized (not paid yet).");
}

/** Move a finalized commission to another payday. */
export async function setPayDateAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  const d = day(f, "payDate");
  if (!d) back(tabOf(p.kind), "Pick a date.", false);
  await db.payout.update({ where: { id: p.id }, data: { payDate: azNoon(d!) } });
  await audit(session.user.id, "payout", p.id, "pay_date", { payDate: d });
  revalidatePath("/payouts"); revalidatePath("/my-commissions");
  back(tabOf(p.kind), "Pay date changed.");
}

/** Commission % and the discount + fee cap (Settings), from the top of the page. */
export async function saveCommissionRulesAction(f: FormData) {
  const session = await requireAccess("commissions", "approve");
  const { setSetting } = await import("@/lib/settings");
  const rate = num(f, "ratePercent"), cap = num(f, "maxConcessionPercent");
  if (rate < 0 || rate > 100 || cap < 0 || cap > 100) back("rep", "Percentages have to be between 0 and 100.", false);
  await setSetting("commissions.ratePercent", rate, session.user.id);
  await setSetting("commissions.maxConcessionPercent", cap, session.user.id);
  if (f.has("tiers")) {
    const base = num(f, "baseRatePercent"), text = str(f, "tiers"), from = str(f, "tiersFrom"), tiers = parseTiers(text);
    if (base < 0 || base > 100) back("rep", "Percentages have to be between 0 and 100.", false);
    if (tiers.length !== text.split("\n").filter((l) => l.trim()).length) back("rep", "Write each tier as: closing ratio | commission, like 20 | 10.", false);
    if (!isMonth(from)) back("rep", "Pick the first month the tiers cover.", false);
    await setSetting("commissions.baseRatePercent", base, session.user.id);
    await setSetting("commissions.tiers", tiers.map((t) => `${t.from} | ${t.rate}`).join("\n"), session.user.id);
    await setSetting("commissions.tiersFrom", from, session.user.id);
  }
  if (f.has("dealerFees")) await setSetting("goodleap.dealerFees", str(f, "dealerFees"), session.user.id);
  if (f.has("cutoffDays")) {
    const cut = Math.round(num(f, "cutoffDays"));
    if (cut < 0 || cut > 13) back("rep", "The cutoff can be 0 to 13 days before payday.", false);
    await setSetting("commissions.cutoffDays", cut, session.user.id);
  }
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
