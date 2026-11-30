"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { repPay, repRows, subRows } from "@/lib/payouts";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => { const v = Number(str(f, k).replace(/[$,%\s]/g, "")); return isFinite(v) ? Math.round(v * 100) / 100 : 0; };
const back = (tab: string, msg: string, ok = true): never => redirect(`/payouts?tab=${tab}&${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

/** The PM finalizes a rep's commission on a completed, fully collected job. */
export async function finalizeRepAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const jobId = str(f, "jobId");
  const [row] = await repRows([jobId]);
  if (!row) return back("rep", "That job has no signed contract or no sales rep.", false);
  if (row.status === "paid") back("rep", "This commission was already finalized.", false);
  if (row.status === "waiting") back("rep", `Not ready yet: ${row.waiting}.`, false);
  const feePct = row.paymentMethod === "financing" ? num(f, "feePct") : 0;
  const other = num(f, "other"), takeOverage = str(f, "takeOverage") === "1";
  const pay = repPay(row, feePct, takeOverage, other);
  const p = await db.payout.create({ data: {
    kind: "rep", jobId, repId: row.rep.id, expected: row.commission, deductions: row.dedTotal, amount: pay.amount, note: str(f, "note") || null, finalizedById: session.user.id,
    details: { plan: str(f, "plan") || null, ratePct: row.ratePct, contractTotal: row.total, discountPct: row.discountPct, feePct, maxPct: row.maxPct, overPct: pay.overPct,
      overageTaken: takeOverage ? pay.overAmount : 0, other, deductions: row.deductions } as Prisma.InputJsonValue } });
  await audit(session.user.id, "payout", p.id, "create", { kind: "rep", jobId, amount: pay.amount });
  revalidatePath("/payouts");
  back("rep", `Commission for ${row.rep.name} on job #${row.job.number} finalized: $${pay.amount.toFixed(2)}.`);
}

/** The PM checks a sub's invoice against the rate sheet and finalizes what they get paid. */
export async function finalizeSubAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const jobId = str(f, "jobId"), crewId = str(f, "crewMemberId");
  const row = (await subRows([jobId])).find((r) => r.crew.id === crewId);
  if (!row) return back("sub", "That crew isn't on this job.", false);
  if (row.status === "paid") back("sub", "This sub payout was already finalized.", false);
  const invoiced = str(f, "invoiced") ? num(f, "invoiced") : null;
  const amount = num(f, "amount");
  if (!(amount >= 0) || !str(f, "amount")) back("sub", "Enter the amount to pay.", false);
  const p = await db.payout.create({ data: {
    kind: "sub", jobId, crewMemberId: crewId, expected: row.expected, invoiced, deductions: row.dedTotal, amount, note: str(f, "note") || null, finalizedById: session.user.id,
    details: { sheet: row.crew.sheet, lines: row.lines, deductions: row.deductions } as Prisma.InputJsonValue } });
  await audit(session.user.id, "payout", p.id, "create", { kind: "sub", jobId, crewId, amount });
  revalidatePath("/payouts");
  back("sub", `${row.crew.name} on job #${row.job.number} finalized: $${amount.toFixed(2)}.`);
}

/** Undo a finalized payout entered by mistake. */
export async function reopenPayoutAction(f: FormData) {
  const session = await requireAccess("commissions", "edit");
  const p = await db.payout.findUniqueOrThrow({ where: { id: str(f, "id") } });
  await db.payout.delete({ where: { id: p.id } });
  await audit(session.user.id, "payout", p.id, "delete", { kind: p.kind, jobId: p.jobId, amount: Number(p.amount) });
  revalidatePath("/payouts");
  back(p.kind, "Reopened. It's back on the list to finalize.");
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
  await audit(session.user.id, "setting", "commissions", "update", { rate, cap });
  revalidatePath("/payouts");
  back("rep", "Commission rules saved.");
}
