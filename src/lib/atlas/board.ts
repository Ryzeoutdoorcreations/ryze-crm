import "server-only";
/**
 * The ATLAS production board (Phase 1, read only): every open native production job with its shadow handoff /
 * readiness check and margin band. Same job set as the ATLAS agent (src/lib/agents/data.ts): production pipeline,
 * not won/lost, not a service call, not Jobber history, not a test customer.
 */
import { db } from "../db";
import { readinessFrom } from "../contracts";
import { profitRows, profitSelect } from "../reports";
import { marginBand, type MarginBand } from "./policy";
import { evaluateJob, type ReadinessJob, type ReadinessResult } from "./readiness";
import { activePolicy } from "./policy-store";

const DAY = 86_400_000;

export type BoardRow = ReadinessJob & {
  stageEnteredAt: Date; contractValue: number; readiness: ReadinessResult;
  margin: { pct: number | null; band: MarginBand; estimate: boolean; price: number; cost: number };
};

export async function atlasBoard(now = new Date()) {
  const { version, policy } = await activePolicy();
  const ours = { jobberId: null, customer: { isTest: false } };
  const jobs = await db.job.findMany({
    where: { ...ours, stage: { is: { pipeline: "PRODUCTION", isWon: false, isLost: false } }, serviceCall: { is: null } },
    orderBy: { number: "asc" },
    select: {
      id: true, number: true, stageEnteredAt: true, contractValue: true, propertyId: true,
      customer: { select: { displayName: true, billingStreet1: true } },
      stage: { select: { key: true, name: true } }, projectManager: { select: { name: true } },
      opportunity: { select: { owner: { select: { name: true } } } },
      quote: { select: { status: true, workDescription: true, opportunityId: true,
        contract: { select: { id: true, quoteId: true, number: true, status: true, paymentMethod: true, depositWaiver: true, depositAmount: true, financingApprovedAt: true, financingLender: true, installAt: true,
          invoices: { where: { status: { not: "void" } }, select: { paid: true } } } } } },
      _count: { select: { photos: { where: { phase: { in: ["site_survey", "before"] } } } } },
      visits: { where: { startAt: { gte: now }, status: { not: "cancelled" } }, orderBy: { startAt: "asc" }, take: 1,
        select: { id: true, startAt: true, assignments: { select: { crewMemberId: true } } } },
      purchaseOrders: { select: { number: true, status: true, deliveryNote: true } },
      permits: { select: { kind: true, name: true, status: true } },
      changeOrders: { where: { status: { notIn: ["void", "declined"] } }, select: { number: true, status: true } },
    },
  });

  // GoodLeap loans for financed contracts with no lender recorded (same lookup as contractReadiness).
  const loanContracts = jobs.flatMap((j) => { const c = j.quote?.contract; return c && c.paymentMethod === "financing" && !c.financingLender ? [c] : []; });
  const loans = loanContracts.length ? await db.financingLoan.findMany({ where: { quoteId: { in: loanContracts.map((c) => c.quoteId) } }, select: { quoteId: true, status: true } }) : [];
  const loansByContract = new Map(loanContracts.map((c) => [c.id, loans.filter((l) => l.quoteId === c.quoteId)]));

  // Profit per job for jobs with a signed contract (Reports › Profit per job math).
  const priced = await db.job.findMany({ where: { id: { in: jobs.map((j) => j.id) }, quote: { contract: { status: "signed" } } }, select: profitSelect });
  const profit = new Map((await profitRows(priced)).map((p) => [p.id, p]));

  const rows: BoardRow[] = jobs.map((j) => {
    const c = j.quote?.contract ?? null;
    const ready = c ? readinessFrom(c, loansByContract.get(c.id) ?? []) : null;
    const p = profit.get(j.id);
    // Commission alone isn't a job budget: some direct cost (materials, vendor bills or crew pay) must be on file.
    const costsKnown = p ? p.price > 0 && p.materials + p.billed + p.crewPay > 0 : null;
    const pct = p && costsKnown ? Math.round(p.margin * 10) / 10 : null;
    const v = j.visits[0];
    const input: ReadinessJob = {
      id: j.id, number: j.number, customer: j.customer.displayName, stageKey: j.stage?.key ?? "", stageName: j.stage?.name ?? "",
      projectManager: j.projectManager?.name ?? null, salesRep: j.opportunity?.owner?.name ?? null,
      contract: c && ready ? { id: c.id, number: c.number, status: c.status, paymentMethod: c.paymentMethod, depositOk: ready.depositOk, financingOk: ready.financingOk } : null,
      quote: j.quote ? { status: j.quote.status, workDescription: j.quote.workDescription } : null,
      hasAddress: !!j.propertyId || !!j.customer.billingStreet1, sitePhotos: j._count.photos, costsKnown,
      nextVisit: v?.startAt ? { id: v.id, startAt: v.startAt, crewIds: v.assignments.map((a) => a.crewMemberId) } : null,
      pos: j.purchaseOrders, permits: j.permits, changeOrders: j.changeOrders,
    };
    return { ...input, stageEnteredAt: j.stageEnteredAt, contractValue: Number(j.contractValue), readiness: evaluateJob(input, now, policy),
      margin: { pct, band: marginBand(pct, policy.margin), estimate: !!p?.notes.length, price: p?.price ?? 0, cost: p?.cost ?? 0 } };
  });

  const in14 = now.getTime() + 14 * DAY;
  const upcoming = rows.filter((r) => r.nextVisit && r.nextVisit.startAt.getTime() < in14).sort((a, b) => a.nextVisit!.startAt.getTime() - b.nextVisit!.startAt.getTime());
  const handoff = rows.filter((r) => ["newly_sold", "to_order", "intro_call", "pre_production"].includes(r.stageKey));
  return { asOf: now, policyVersion: version, policy, rows, upcoming, handoff };
}
export type AtlasBoard = Awaited<ReturnType<typeof atlasBoard>>;
