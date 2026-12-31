// Local-database test: an Owner who runs leads has a leaderboard row in every period; other owners don't (src/lib/leaderboard.ts).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/leaderboard-owner-db.test.ts
import { test, after } from "node:test";
import assert from "node:assert/strict";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const tag = `board-${Date.now()}`;
const H = 3_600_000;
let db: typeof import("../../src/lib/db").db;

after(async () => {
  if (skip) return;
  await db.appointment.deleteMany({ where: { customer: { displayName: tag } } });
  await db.customer.deleteMany({ where: { displayName: tag } });
  await db.salesCarryover.deleteMany({ where: { repName: { startsWith: tag, mode: "insensitive" } } });
  await db.user.deleteMany({ where: { name: { startsWith: tag } } });
  await db.$disconnect();
});

test("owners who run leads are on the board, other owners aren't", { skip }, async () => {
  ({ db } = await import("../../src/lib/db"));
  const { leaderboardFor } = await import("../../src/lib/leaderboard");
  const role = await db.role.findUniqueOrThrow({ where: { key: "owner" } });
  const owner = (n: string) => db.user.create({ data: { name: `${tag} ${n}`, email: `${tag}-${n}@example.test`, passwordHash: "x", roleId: role.id } });
  const [carried, runs, idle] = [await owner("carried"), await owner("runs"), await owner("idle")];
  const now = Date.now();
  // Carried-over sale from long before the period, name in another case.
  await db.salesCarryover.create({ data: { repName: carried.name.toUpperCase(), soldOn: new Date(now - 200 * 24 * H), revenue: 5000, sales: 1, sits: 2 } });
  const c = await db.customer.create({ data: { displayName: tag } });
  await db.appointment.create({ data: { type: "sales", status: "ran", customerId: c.id, assignedToId: runs.id, startAt: new Date(now - 5 * H), endAt: new Date(now - 4 * H) } });

  const week = await leaderboardFor({ gte: new Date(now - 7 * 24 * H), lt: new Date(now) });
  const row = (id: string) => week.filter((r) => r.id === id);
  assert.deepEqual(row(carried.id).map((r) => [r.sits, r.sales, r.revenue]), [[0, 0, 0]]);
  assert.deepEqual(row(runs.id).map((r) => [r.sits, r.sales]), [[1, 0]]);
  assert.equal(row(idle.id).length, 0);

  // The same people get a row on Command Center › Targets.
  const { activeSellers } = await import("../../src/lib/leaderboard");
  const targets = new Set((await activeSellers()).map((u) => u.id));
  assert.deepEqual([carried.id, runs.id, idle.id].map((id) => targets.has(id)), [true, true, false]);

  // All time: one row each, with the carried-over numbers on the owner's own row.
  const all = (await leaderboardFor({ lt: new Date(now) })).filter((r) => r.name.toLowerCase().includes(`${tag} carried`));
  assert.deepEqual(all.map((r) => [r.id, r.sits, r.sales, r.revenue]), [[carried.id, 2, 1, 5000]]);
});
