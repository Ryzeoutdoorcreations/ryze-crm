/**
 * Checks the real dedupe store (LsaGhlSync + lock) against a LOCAL Postgres: claim races, resume, lock.
 * Refuses any database that isn't on localhost. Run: npm run test:lsa-db (needs DATABASE_URL to a local database
 * with migrations applied). Deletes only LsaGhlSync rows and lsaghl.* settings in that local database.
 */
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) { console.error("Refusing: DATABASE_URL must point at localhost."); process.exit(1); }
import assert from "node:assert/strict";
import { dbStore } from "../server";
import { db } from "../../db";
const lead = (id: string) => ({ id, resourceName: "", type: "PHONE_CALL", status: "NEW", category: "", service: "", name: "", phone: "", email: "", created: "", charged: false, creditState: "", locale: "" });
(async () => {
  await db.lsaGhlSync.deleteMany({}); await db.setting.deleteMany({ where: { key: { startsWith: "lsaghl." } } });
  const s = dbStore("1234567890");
  // lock: one holder at a time
  assert.equal(await s.acquireLock("A", 600000), true);
  assert.equal(await s.acquireLock("B", 600000), false);
  await s.releaseLock("B"); assert.equal(await s.acquireLock("B", 600000), false); // B can't release A's
  await s.releaseLock("A"); assert.equal(await s.acquireLock("B", 600000), true); await s.releaseLock("B");
  // 10 runs claim the same lead at once: exactly one wins
  const wins = (await Promise.all(Array.from({ length: 10 }, (_, i) => s.claim(lead("L1"), `run${i}`)))).filter(Boolean);
  assert.equal(wins.length, 1);
  const winner = (await db.lsaGhlSync.findUnique({ where: { lsaLeadId: "L1" } }))!.claimedBy!;
  await s.saveProgress(lead("L1"), winner, { inflight: "create" });
  await assert.rejects(s.saveProgress(lead("L1"), "intruder", { inflight: null }));
  // A pending row is never taken over by claim, however old (sweep decides).
  await db.$executeRaw`UPDATE "LsaGhlSync" SET "updatedAt" = now() - interval '2 hours' WHERE "lsaLeadId" = 'L1'`;
  assert.equal(await s.claim(lead("L1"), "late"), null);
  // Stale pending WITH a write in flight → needs_review; WITHOUT → failed and listed for re-reading.
  await s.claim(lead("L2"), "deadrun");
  await db.$executeRaw`UPDATE "LsaGhlSync" SET "updatedAt" = now() - interval '2 hours' WHERE "lsaLeadId" = 'L2'`;
  await s.claim(lead("L3"), "liverun"); // fresh: left alone
  const sw = await s.sweep(60 * 60_000);
  assert.equal(sw.toReview, 1);
  assert.deepEqual(sw.retryIds, ["L2"]);
  assert.equal((await db.lsaGhlSync.findUnique({ where: { lsaLeadId: "L1" } }))!.status, "needs_review");
  assert.equal((await db.lsaGhlSync.findUnique({ where: { lsaLeadId: "L3" } }))!.status, "pending");
  // Retry of a failed row: progress comes back, attempts counted, then finished rows are never claimed again.
  const p = await s.claim(lead("L2"), "retry");
  assert.equal(p!.attempts, 2); assert.equal(p!.inflight, null);
  await s.finish(lead("L2"), "retry", "missing_in_ghl", "not in GoHighLevel");
  assert.equal(await s.claim(lead("L2"), "again"), null);
  assert.deepEqual([...(await s.handled(["L1", "L2", "L3"]))].sort(), ["L1", "L2"]);
  await s.markSkipped(lead("L4"), "status"); assert.equal((await s.handled(["L4"])).size, 1);
  await s.setLastRun(new Date("2026-12-17T04:45:00Z")); assert.equal((await s.lastRun())!.toISOString(), "2026-12-17T04:45:00.000Z");
  await db.lsaGhlSync.deleteMany({}); await db.setting.deleteMany({ where: { key: { startsWith: "lsaghl." } } });
  console.log("DB store checks passed (local Postgres)");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
