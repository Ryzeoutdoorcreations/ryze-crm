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
  await s.saveProgress(lead("L1"), winner, { ghlContactId: "c1", ghlNew: true, tagsAdded: true });
  await assert.rejects(s.saveProgress(lead("L1"), "intruder", { noteAdded: true }));
  await s.markFailed(lead("L1"), winner, "HighLevel 500", false);
  // retry: progress comes back, attempts counted
  const p = await s.claim(lead("L1"), "retry");
  assert.equal(p!.ghlContactId, "c1"); assert.equal(p!.tagsAdded, true); assert.equal(p!.noteAdded, false); assert.equal(p!.attempts, 2);
  await s.finish(lead("L1"), "retry", "synced");
  assert.equal(await s.claim(lead("L1"), "again"), null);
  assert.deepEqual([...(await s.handled(["L1", "L2"]))], ["L1"]);
  await s.markSkipped(lead("L2"), "status"); assert.equal((await s.handled(["L2"])).size, 1);
  await s.setLastRun(new Date("2026-12-17T04:45:00Z")); assert.equal((await s.lastRun())!.toISOString(), "2026-12-17T04:45:00.000Z");
  await db.lsaGhlSync.deleteMany({}); await db.setting.deleteMany({ where: { key: { startsWith: "lsaghl." } } });
  console.log("DB store checks passed (local Postgres)");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
