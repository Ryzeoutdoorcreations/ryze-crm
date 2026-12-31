// Synthetic ATLAS demo data for local screenshots only (fake names, local DB). Run:
//   DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx tests/e2e/atlas-seed.ts
import { db } from "../../src/lib/db";

const url = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) throw new Error("Local database only.");
const H = 3_600_000, D = 24 * H;
const now = Date.now();

async function main() {
  const stage = async (key: string) => db.pipelineStage.findFirstOrThrow({ where: { pipeline: "PRODUCTION", key } });
  const sales = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", isWon: true } });
  const pmRole = await db.role.findUniqueOrThrow({ where: { key: "production_manager" } });
  const repRole = await db.role.findUniqueOrThrow({ where: { key: "sales_rep" } });
  const pm = await db.user.upsert({ where: { email: "pm@example.test" }, update: {}, create: { name: "Pat Morgan", email: "pm@example.test", passwordHash: "x", roleId: pmRole.id } });
  const rep = await db.user.upsert({ where: { email: "rep@example.test" }, update: {}, create: { name: "Rae Lopez", email: "rep@example.test", passwordHash: "x", roleId: repRole.id } });
  const crewA = await db.crewMember.upsert({ where: { name: "Crew Alpha" }, update: {}, create: { name: "Crew Alpha" } });
  const crewB = await db.crewMember.upsert({ where: { name: "Crew Bravo" }, update: {}, create: { name: "Crew Bravo" } });
  let n = 7000 + Math.floor(Math.random() * 900);
  type Spec = { name: string; stage: string; total: number; signed: boolean; deposit: boolean; pm: boolean; visitIn?: number; crew?: string[]; po?: string; permit?: string; desc?: boolean };
  const specs: Spec[] = [
    { name: "Jordan Avery", stage: "materials_ordered", total: 24_500, signed: true, deposit: true, pm: true, visitIn: 1.2, crew: [crewA.id], po: "received", desc: true },
    { name: "Casey Brooks", stage: "materials_ordered", total: 18_900, signed: true, deposit: true, pm: true, visitIn: 2, crew: [crewB.id], po: "sent", desc: true },
    { name: "Morgan Lee", stage: "pre_production", total: 31_200, signed: true, deposit: true, pm: true, visitIn: 4, crew: [], po: "draft", permit: "submitted", desc: false },
    { name: "Taylor Quinn", stage: "materials_pending", total: 12_750, signed: true, deposit: false, pm: false, visitIn: 6, crew: [crewA.id], desc: true },
    { name: "Riley Shaw", stage: "newly_sold", total: 42_000, signed: true, deposit: true, pm: false, desc: false },
    { name: "Drew Patel", stage: "newly_sold", total: 9_800, signed: false, deposit: false, pm: false, desc: true },
    { name: "Sam Ortiz", stage: "intro_call", total: 15_400, signed: true, deposit: true, pm: true, desc: true },
  ];
  for (const s of specs) {
    const c = await db.customer.create({ data: { displayName: `${s.name} (demo)`, billingStreet1: "100 E Demo St" } });
    const opp = await db.opportunity.create({ data: { title: "Backyard", customerId: c.id, stageId: sales.id, ownerId: rep.id, value: s.total } });
    const q = await db.quote.create({ data: { number: n, status: s.signed ? "converted" : "sent", customerId: c.id, opportunityId: opp.id, workDescription: s.desc ? "Turf and pavers in the back yard" : null } });
    const ct = await db.contract.create({ data: { number: n, quoteId: q.id, customerId: c.id, opportunityId: opp.id, title: "Demo", scope: {}, terms: "Demo", total: s.total,
      status: s.signed ? "signed" : "sent", signedAt: s.signed ? new Date(now - 3 * D) : null, depositAmount: s.total / 2, paymentMethod: "card" } });
    const job = await db.job.create({ data: { number: n, customerId: c.id, opportunityId: opp.id, quoteId: q.id, stageId: (await stage(s.stage)).id, contractValue: s.total, projectManagerId: s.pm ? pm.id : null, stageEnteredAt: new Date(now - 4 * D) } });
    if (s.deposit) {
      const inv = await db.invoice.create({ data: { number: n, status: "partial", customerId: c.id, jobId: job.id, contractId: ct.id, total: s.total, paid: s.total / 2, balance: s.total / 2, issuedAt: new Date(now - 3 * D) } });
      await db.payment.create({ data: { invoiceId: inv.id, amount: s.total / 2, method: "card", receivedAt: new Date(now - 3 * D) } });
    }
    if (s.visitIn != null) {
      const start = new Date(now + s.visitIn * D);
      await db.visit.create({ data: { jobId: job.id, status: "scheduled", startAt: start, endAt: new Date(start.getTime() + 8 * H), assignments: { create: (s.crew ?? []).map((id) => ({ crewMemberId: id })) } } });
    }
    if (s.po) await db.purchaseOrder.create({ data: { jobId: job.id, status: s.po } });
    if (s.permit) await db.jobPermit.create({ data: { jobId: job.id, kind: "city", name: "City of Chandler permit", status: s.permit } });
    if (s.signed) await db.jobPhoto.create({ data: { customerId: c.id, jobId: job.id, phase: "before", mime: "image/jpeg" } });
    n++;
  }
  console.log("seeded", specs.length);
}
main().finally(() => db.$disconnect());
