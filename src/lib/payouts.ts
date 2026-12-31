/**
 * Rep commissions and subcontractor pay, for the project manager to check and finalize (David, 2026-11-29):
 *  - Rep: a % of the gross contract total (the signed addendum's tiers with a month-end true-up, src/lib/commission-tiers.ts;
 *    a flat 10% for sales not on the addendum), paid once the job is complete and the money is collected,
 *    minus the deductions the PM logged on the job. The rep's discount + GoodLeap's dealer fee together can't
 *    pass 15% of the project; jobs over it are flagged, and the PM can take the overage off the commission.
 *  - Sub: each sub is on one of two install rate sheets. Expected pay = each contract line's quantity × that
 *    sheet's install rate; the PM types the sub's invoice total, sees the difference, and the sub's deductions come off.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { changeOrderAdjustLines, scopeLines, type AdjustLine } from "./adjustments";
import type { Scope } from "./contracts";
import { offOriginal } from "./quote-math";
import { goodleapPlans } from "./goodleap-plans";
import { planFromLoan } from "./goodleap";
import { addendumDates, lockedMonths, tierConfig } from "./commission-months";
import { monthOf, onTiers, trueUpAmount, type PaidDetails } from "./commission-tiers";
import { azDay } from "./payday";
import { isOutOfTown, linkedService, loadLinks, rateFor, serviceName, toRateRow, type Links, type RateRow } from "./install-rates";

const r2 = (v: number) => Math.round(v * 100) / 100;
const key = (s: string) => s.trim().toLowerCase();

/** GoodLeap's dealer fee as a % if its loan data carries one (field names vary), else null so the PM types it. */
export function dealerFeePercent(raw: unknown): number | null {
  let found: number | null = null;
  const walk = (v: unknown, depth: number) => {
    if (found !== null || !v || typeof v !== "object" || depth > 5) return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (/dealer.?fee|fee.?(percent|rate|pct)|merchant.?fee/i.test(k) && x !== null && x !== "" && typeof x !== "object" && !isNaN(Number(x))) {
        const n = Number(x);
        found = n > 0 && n < 1 ? r2(n * 100) : r2(n);
        return;
      }
      walk(x, depth + 1);
    }
  };
  walk(raw, 0);
  return found;
}

const jobInclude = {
  customer: { select: { id: true, displayName: true } },
  property: { select: { city: true } },
  stage: { select: { key: true, name: true, color: true } },
  opportunity: { select: { appointments: { where: { type: "sales", status: { not: "cancelled" } }, select: { createdAt: true }, orderBy: { createdAt: "asc" } }, owner: { select: { id: true, name: true, active: true, deletedAt: true } } } },
  quote: { select: { approvedOptionId: true, goodleapPlan: true, dealerFeePercent: true, contract: { select: { total: true, scope: true, paymentMethod: true, financingLender: true, status: true, signedAt: true, depositInAt: true } },
    options: { select: { id: true, selected: true, lineItems: { select: { name: true, productId: true } } } } } },
  invoices: { where: { status: { not: "void" } }, select: { total: true, paid: true, balance: true, payments: { where: { amount: { gt: 0 } }, select: { receivedAt: true } } } },
  adjustments: { where: { status: "open" } },
  payouts: true,
  // Signed change orders added to the job (David 2026-12-02): they count toward commission (10% of gross) and sub pay.
  changeOrders: { where: { status: "approved", appliedAt: { not: null } }, select: { number: true, total: true,
    lines: { select: { name: true, quantity: true, unit: true, unitPrice: true, productId: true } } } },
  visits: { select: { assignments: { select: { crewMember: { select: { id: true, name: true, kind: true, rateSheetId: true } } } } } },
} as const;

async function loadJobs(jobIds?: string[], ownerId?: string) {
  return db.job.findMany({
    where: { ...(jobIds ? { id: { in: jobIds } } : {}), ...(ownerId ? { opportunity: { ownerId } } : {}), quote: { contract: { status: "signed" } }, customer: { isTest: false } },
    include: jobInclude, orderBy: { number: "desc" }, take: jobIds ? undefined : 400,
  });
}
type LoadedJob = Awaited<ReturnType<typeof loadJobs>>[number];

const jobInfo = (j: LoadedJob) => ({ id: j.id, number: j.number, title: j.title, customer: j.customer.displayName, stage: j.stage, completedAt: j.completedAt, rep: j.opportunity?.owner ?? null });
const dedInfo = (a: LoadedJob["adjustments"][number]) => ({ id: a.id, reason: a.reason, item: a.item, amount: Number(a.amount) });

export type RepRow = Awaited<ReturnType<typeof repRows>>[number];
/** ownerId: only that rep's jobs (the rep's own "My commissions" page). */
export async function repRows(jobIds?: string[], ownerId?: string) {
  const [jobs, cfg, maxPct, signed, locks] = await Promise.all([loadJobs(jobIds, ownerId), tierConfig(), getSetting("commissions.maxConcessionPercent"), addendumDates(), lockedMonths()]);
  const thisMonth = monthOf(new Date());
  const [loans, plans] = await Promise.all([
    db.financingLoan.findMany({ where: { OR: [{ jobId: { in: jobs.map((j) => j.id) } }, { quoteId: { in: jobs.map((j) => j.quoteId).filter(Boolean) as string[] } }] }, select: { jobId: true, quoteId: true, raw: true, rawStatus: true } }),
    goodleapPlans().catch(() => [])]);
  // When a rep whose login is off left: the day they were deleted, else the last time their login was turned off.
  const gone = [...new Set(jobs.map((j) => j.opportunity?.owner).filter((o) => o && !o.active && !o.deletedAt).map((o) => o!.id))];
  const offs = gone.length ? await db.auditLog.findMany({ where: { entity: "user", entityId: { in: gone }, action: "deactivate" }, select: { entityId: true, createdAt: true }, orderBy: { createdAt: "asc" } }) : [];
  const offAt = new Map(offs.map((o) => [o.entityId, o.createdAt]));
  return jobs.filter((j) => j.opportunity?.owner).map((j) => {
    const c = j.quote!.contract!;
    const { active, deletedAt, ...rep } = j.opportunity!.owner!;
    const left = !active || !!deletedAt, leftAt = deletedAt ?? offAt.get(rep.id) ?? null;
    const scope = c.scope as unknown as Scope | null;
    const coTotal = r2(j.changeOrders.reduce((s, co) => s + Number(co.total), 0));
    const total = r2(Number(c.total) + coTotal), subtotal = Number(scope?.subtotal ?? total), discount = Number(scope?.discount ?? 0);
    // Price raise (David 2026-12-09): commission is on the raised total, but the discount counts from the price before the raise
    const raise = Number(scope?.raise ?? 0);
    const { original, percent: discountPct } = offOriginal(subtotal, discount, raise);
    const loan = loans.find((l) => l.jobId === j.id) ?? loans.find((l) => j.quoteId && l.quoteId === j.quoteId);
    // The plan saved on the quote (rep picked it, or the GoodLeap application sent it), else read off GoodLeap's loan data.
    const loanPlan = !j.quote!.goodleapPlan && loan ? planFromLoan(plans, loan.raw) : null;
    const quoteFee = j.quote!.dealerFeePercent !== null ? Number(j.quote!.dealerFeePercent) : loanPlan ? loanPlan.fee : null;
    const feePct = c.paymentMethod === "financing" ? c.financingLender ? (j.quote!.goodleapPlan ? null : quoteFee) : (quoteFee ?? (loan ? dealerFeePercent(loan.raw) ?? dealerFeePercent(loan.rawStatus) : null)) : 0;
    const overPct = feePct === null ? null : r2(Math.max(0, discountPct + feePct - maxPct));
    const payout = j.payouts.find((p) => p.kind === "rep") ?? null, tup = j.payouts.find((p) => p.kind === "rep_trueup") ?? null;
    const paidDetails = (payout?.details ?? {}) as PaidDetails;
    // The month it was sold: when the deposit came in (a finished job always has one, even if the deposit was never dated).
    const soldAt = c.depositInAt ?? (j.completedAt ? c.signedAt ?? j.completedAt : null), soldMonth = soldAt ? monthOf(soldAt) : null;
    const payeeId = payout?.repId ?? rep.id, signedOn = signed.get(payeeId)?.on ?? null;
    // The appointment that led to the sale: the last one set before it. No appointment = the day it was signed.
    const appt = j.opportunity!.appointments.filter((a) => !soldAt || a.createdAt <= soldAt).at(-1)?.createdAt ?? c.signedAt ?? soldAt ?? j.createdAt;
    const tiered = onTiers({ month: soldMonth ?? thisMonth, from: cfg.from, signedOn, apptSetOn: azDay(appt) });
    const lock = tiered && soldMonth ? locks.get(`${payeeId}|${soldMonth}`) ?? null : null;
    const nowRate = tiered ? lock?.ratePct ?? cfg.base : cfg.flat;
    // Once finalized, the rate it was finalized at.
    const ratePct = payout ? Number(paidDetails.ratePct ?? nowRate) : nowRate;
    const invoiced = j.invoices.reduce((s, i) => s + Number(i.total), 0);
    const balance = r2(j.invoices.reduce((s, i) => s + Number(i.balance), 0));
    // Collected in full: the whole contract (with change orders) is invoiced and nothing is left owing.
    const fullyInvoiced = j.invoices.length > 0 && invoiced >= total - 0.01, collected = fullyInvoiced && balance <= 0.01;
    // Earned the day it was both complete and paid in full.
    const earnedAt = j.completedAt && collected ? new Date(Math.max(+j.completedAt, ...j.invoices.flatMap((i) => i.payments.map((p) => +p.receivedAt)))) : null;
    // A rep who left or was let go isn't paid on jobs that weren't complete and paid in full by their last day (David 2026-12-30).
    const forfeited = !payout && left && (!earnedAt || (!!leftAt && azDay(earnedAt) > azDay(leftAt)));
    const commission = forfeited ? 0 : r2((ratePct / 100) * total);
    const up = payout && lock ? trueUpAmount({ expected: Number(payout.expected), deductions: Number(payout.deductions), details: paidDetails }, lock.ratePct, total) : null;
    const trueUp = !tiered && !tup ? null : {
      month: soldMonth, payeeId, lock, payout: tup, baseRate: lock?.baseRate ?? cfg.base,
      // pending: the month isn't over. included: finished after the month closed, so the full rate is paid in one go.
      // none: the month earned no more than was already paid. owed → finalized → paid: the separate true-up.
      state: tup ? (tup.paidAt ? ("paid" as const) : ("finalized" as const)) : !lock ? ("pending" as const)
        : !payout ? (lock.ratePct > lock.baseRate ? ("included" as const) : ("none" as const)) : up!.amount > 0 ? ("owed" as const) : ("none" as const),
      diffPct: up?.diffPct ?? (lock ? r2(lock.ratePct - lock.baseRate) : 0), gross: up?.gross ?? 0, carried: up?.carried ?? 0, amount: tup ? Number(tup.amount) : up?.amount ?? 0,
    };
    const deductions = j.adjustments.filter((a) => a.chargeTo === "rep" && a.repId === rep.id);
    const dedTotal = r2(deductions.reduce((s, a) => s + Number(a.amount), 0));
    const waiting = forfeited ? "Rep left before this job was complete and paid in full, so no commission"
      : !j.completedAt ? "Job not complete yet"
      : !fullyInvoiced ? "Not fully invoiced yet"
      : balance > 0.01 ? `$${balance.toLocaleString("en-US", { minimumFractionDigits: 2 })} still to collect` : null;
    return {
      job: jobInfo(j), rep, collected, plan: j.quote!.goodleapPlan ?? loanPlan?.name ?? null, total, contractTotal: Number(c.total), coTotal, coCount: j.changeOrders.length, subtotal, original, raise, discount, discountPct, paymentMethod: c.paymentMethod, lender: c.financingLender ?? "GoodLeap", feePct, maxPct, overPct,
      ratePct, commission, left, forfeited, earnedAt, soldMonth, trueUp, cancelled: j.stage?.key === "cancelled", deductions: deductions.map(dedInfo), dedTotal,
      // Waiting → Ready to pay → Finalized (PM checked it; scheduled for a payday) → Paid (the money went out).
      status: payout ? (payout.paidAt ? ("paid" as const) : ("finalized" as const)) : waiting ? ("waiting" as const) : ("ready" as const), waiting, payout,
    };
  });
}

/** Commission math, shared by the page preview and the finalize action so they always agree. */
export function repPay(row: Pick<RepRow, "commission" | "dedTotal" | "discountPct" | "maxPct" | "original">, feePct: number, takeOverage: boolean, other: number) {
  const overPct = r2(Math.max(0, row.discountPct + feePct - row.maxPct));
  // the over-the-limit part is a % of the price before any price raise
  const overAmount = r2((overPct / 100) * row.original);
  const amount = r2(Math.max(0, row.commission - row.dedTotal - (takeOverage ? overAmount : 0) - other));
  return { overPct, overAmount, amount };
}

/** Why a contract line pays the sub nothing, in plain words for the job page and /payouts. */
function unpaidWhy(line: { name: string; productId: string | null }, rows: RateRow[], allServices: Set<string>, links: Links, hasSheet: boolean) {
  if (!hasSheet) return "crew isn't on a pay tier";
  const linked = linkedService(links, line);
  if (linked === "none") return "set as not sub work";
  if (linked && !allServices.has(linked.toLowerCase())) return `linked to "${linked}", which isn't on the rate sheets any more`;
  if (linked) return `linked to "${linked}", which isn't on this crew's tier`;
  return rows.length ? "no rate matches it" : "the tier has no rates";
}

type SubLine = AdjustLine & { rate: number | null; expected: number; service: string | null; outOfTown: boolean; why: string | null };
function subLinesFor(j: LoadedJob, rates: Map<string, RateRow[]>, sheet: { id: string; outOfTownCities: string } | null, links: Links) {
  const allServices = new Set([...rates.values()].flat().map((r) => serviceName(r).toLowerCase()));
  const coLines = j.changeOrders.flatMap((co) => co.lines);
  const lines = [...scopeLines(j.quote?.contract?.scope), ...changeOrderAdjustLines(coLines)];
  const opt = j.quote?.options.find((o) => o.id === j.quote?.approvedOptionId) ?? j.quote?.options.find((o) => o.selected);
  const productOf = new Map([...(opt?.lineItems ?? []), ...coLines].map((l) => [key(l.name), l.productId]));
  const rows = sheet ? rates.get(sheet.id) ?? [] : [];
  const away = sheet ? isOutOfTown(sheet.outOfTownCities, j.property?.city) : false;
  return lines.map((l): SubLine => {
    const productId = productOf.get(key(l.name)) ?? null;
    const hit = rateFor(rows, { name: l.name, productId, quantity: l.quantity }, away, links);
    return { ...l, rate: hit ? hit.rate : null, expected: hit ? r2(l.quantity * hit.rate) : 0, service: hit?.row.name ?? null, outOfTown: !!hit?.outOfTown,
      why: hit ? null : unpaidWhy({ name: l.name, productId }, rows, allServices, links, !!sheet) };
  });
}

export type SubRow = Awaited<ReturnType<typeof subRows>>[number];
export async function subRows(jobIds?: string[]) {
  const [jobs, rateRows, sheets, links] = await Promise.all([loadJobs(jobIds), db.installRate.findMany(),
    db.rateSheet.findMany({ select: { id: true, name: true, outOfTownCities: true } }), loadLinks()]);
  const rates = new Map<string, RateRow[]>();
  for (const r of rateRows) rates.set(r.sheetId, [...(rates.get(r.sheetId) ?? []), toRateRow(r)]);
  const sheetName = new Map(sheets.map((s) => [s.id, s.name]));
  const sheetById = new Map(sheets.map((s) => [s.id, s]));
  return jobs.flatMap((j) => {
    const crews = new Map(j.visits.flatMap((v) => v.assignments.map((a) => [a.crewMember.id, a.crewMember] as const)));
    return [...crews.values()].filter((c) => c.kind === "subcontractor" || c.rateSheetId).map((crew) => {
      const lines = subLinesFor(j, rates, crew.rateSheetId ? sheetById.get(crew.rateSheetId) ?? null : null, links);
      // A sub only installs what its sheet has a rate for (the turf crew's sheet has turf, etc.), so only those lines count.
      const priced = lines.filter((l) => l.rate !== null);
      const expected = r2(priced.reduce((s, l) => s + l.expected, 0));
      const deductions = j.adjustments.filter((a) => a.chargeTo === "sub" && a.crewMemberId === crew.id);
      const dedTotal = r2(deductions.reduce((s, a) => s + Number(a.amount), 0));
      const payout = j.payouts.find((p) => p.kind === "sub" && p.crewMemberId === crew.id) ?? null;
      return {
        job: jobInfo(j), crew: { id: crew.id, name: crew.name, sheet: crew.rateSheetId ? sheetName.get(crew.rateSheetId) ?? null : null },
        lines: priced, unpriced: lines.filter((l) => l.rate === null).map((l) => l.name),
        unpaid: lines.filter((l) => l.rate === null).map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit, why: l.why ?? "" })), expected,
        deductions: deductions.map(dedInfo), dedTotal,
        status: payout ? (payout.paidAt ? ("paid" as const) : ("finalized" as const)) : j.completedAt ? ("ready" as const) : ("waiting" as const), payout,
      };
    });
  });
}
