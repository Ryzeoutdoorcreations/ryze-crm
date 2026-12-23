// Local-database test: the home page scoreboard shows the same numbers as Reports, the leaderboard and Payouts, and each role gets its own (src/lib/home-board.ts).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/home-board-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `home-${Date.now()}`;
const H = 3_600_000;
let db: typeof import("../../src/lib/db").db;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

after(async () => {
  if (skip) return;
  const c = { customer: { displayName: { startsWith: tag } } };
  await db.subInvoice.deleteMany({ where: { job: c } });
  await db.payment.deleteMany({ where: { invoice: c } });
  await db.invoice.deleteMany({ where: c });
  await db.contract.deleteMany({ where: c });
  await db.job.deleteMany({ where: c });
  await db.quote.deleteMany({ where: c });
  await db.appointment.deleteMany({ where: c });
  await db.opportunity.deleteMany({ where: c });
  await db.customer.deleteMany({ where: { displayName: { startsWith: tag } } });
  await db.crewMember.deleteMany({ where: { name: { startsWith: tag } } });
  await db.user.deleteMany({ where: { name: { startsWith: tag } } });
  await db.role.deleteMany({ where: { key: tag } });
  await db.$disconnect();
});

test("the scoreboard matches Reports for every role", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { homeBoard, homeWatch } = await import("../../src/lib/home-board");
  const { moneyReport, reportPeriod, salesReport } = await import("../../src/lib/reports");
  const { mergePermissions } = await import("../../src/lib/permissions");
  type Perms = import("../../src/lib/permissions").PermissionMap;

  const roles = Object.fromEntries((await db.role.findMany()).map((r) => [r.key, r]));
  const person = async (n: string, roleId: string) => {
    const u = await db.user.create({ data: { name: `${tag} ${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", roleId }, include: { role: true } });
    return { user: u, perms: mergePermissions(u.role.permissions as Perms) };
  };
  const coordinatorRole = await db.role.create({ data: { key: tag, name: "Project Coordinator", permissions: { quotes: ["view"], projects: ["view"] } } });
  const owner = await person("owner", roles.owner.id), rep = await person("rep", roles.sales_rep.id), other = await person("other", roles.sales_rep.id);
  const coordinator = await person("coordinator", coordinatorRole.id), setter = await person("setter", roles.setter.id);

  const stage = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "SALES", isLost: false } });
  const now = Date.now();
  let n = Math.floor(now / 1000) % 1_000_000_000;
  // A sale: a deal with an appointment that ran, a signed contract with its deposit in, and an invoice half paid and overdue.
  const sale = async (ownerId: string, total: number, isTest = false) => {
    const c = await db.customer.create({ data: { displayName: `${tag} ${++n}`, isTest } });
    const o = await db.opportunity.create({ data: { title: tag, customerId: c.id, stageId: stage.id, ownerId } });
    await db.appointment.create({ data: { type: "sales", status: "ran", startAt: new Date(now - 60_000), endAt: new Date(now), customerId: c.id, opportunityId: o.id, assignedToId: ownerId } });
    const q = await db.quote.create({ data: { number: ++n, status: "approved", customerId: c.id, opportunityId: o.id, total } });
    const k = await db.contract.create({ data: { number: ++n, quoteId: q.id, customerId: c.id, opportunityId: o.id, status: "signed", title: tag, scope: [], terms: "", total, signedAt: new Date(now), depositInAt: new Date(now - 60_000) } });
    const i = await db.invoice.create({ data: { number: ++n, status: "partial", customerId: c.id, contractId: k.id, total, paid: total / 2, balance: total / 2, issuedAt: new Date(now), dueAt: new Date(now - 72 * H) } });
    await db.payment.create({ data: { invoiceId: i.id, amount: total / 2, method: "check", receivedAt: new Date(now - 60_000) } });
    return c;
  };
  await sale(rep.user.id, 10_000);
  const c2 = await sale(other.user.id, 30_000);
  await sale(rep.user.id, 99_000, true); // a test customer never counts
  await db.appointment.create({ data: { type: "sales", status: "ran", startAt: new Date(now - 60_000), endAt: new Date(now), customerId: c2.id, assignedToId: rep.user.id } });

  for (const period of ["month", "year"] as const) {
    const at = new Date(), p = reportPeriod(period, undefined, undefined, at);
    const [board, sales, money, mine] = [(await homeBoard(owner, period, at))!, await salesReport(p), await moneyReport(p), (await homeBoard(rep, period, at))!];
    const tile = (b: typeof board, l: string) => b.tiles.find((t) => t.label === l)!.value;
    assert.equal(board.main.value, usd(sales.total.revenue));
    assert.equal(tile(board, "Close rate"), `${Math.round((sales.total.sales / sales.total.sits) * 100)}%`);
    assert.equal(tile(board, "Collected"), usd(money.collected));
    assert.equal(tile(board, "Still owed"), usd(money.owedTotal));
    // The rep: their own sales, with the company's under it, and nothing else.
    assert.equal(mine.main.value, "$10,000");
    assert.equal(mine.company, board.main.value);
    assert.deepEqual(mine.tiles.map((t) => [t.label, t.value]), [["My close rate", "50%"], ["Leads ran", "2"]]);
    // The Project Coordinator: the Owner's numbers, without links to reports their role can't open.
    const same = (await homeBoard(coordinator, period, at))!;
    assert.deepEqual(same.tiles.map((t) => t.value), board.tiles.map((t) => t.value));
    assert.ok(same.tiles.every((t) => t.href === null) && !same.canSetGoal);
  }
  assert.equal(await homeBoard(setter, "month"), null);
  assert.equal(await homeWatch(rep), null);

  // Approvals: a pending discount and a sub's invoice; the invoice only for people who can open Payouts.
  const before = (await homeWatch(owner))!.approvals.length;
  await db.quote.create({ data: { number: ++n, status: "draft", customerId: c2.id, discountStatus: "pending" } });
  const job = await db.job.create({ data: { number: ++n, customerId: c2.id, title: tag, stageId: (await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "PRODUCTION" } })).id } });
  const crew = await db.crewMember.create({ data: { name: `${tag} crew` } });
  await db.subInvoice.create({ data: { jobId: job.id, crewMemberId: crew.id, submittedById: owner.user.id, lines: [], extras: [], lineTotal: 1, extraTotal: 0, total: 1 } });
  assert.equal((await homeWatch(owner))!.approvals.length, before + 2);
  assert.ok((await homeWatch(coordinator))!.approvals.every((a) => a.what !== "Sub invoice"));
  await db.payout.create({ data: { kind: "sub", jobId: job.id, crewMemberId: crew.id, expected: 1, amount: 1 } });
  assert.equal((await homeWatch(owner))!.approvals.length, before + 1);
});
