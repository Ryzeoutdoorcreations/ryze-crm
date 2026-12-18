/**
 * Checks the real dedupe store (LsaGhlSync + lock) against a LOCAL Postgres: claim races, resume, lock, stale recovery,
 * a person's decisions and notes, account-scoped sweep, retry order, and a full review-mode run over legacy rows with a
 * fake GoHighLevel (fetch is replaced; nothing leaves this machine). Synthetic ids only.
 * Refuses any database that isn't on localhost. Run: npm run test:lsa-db (needs DATABASE_URL to a local database
 * with migrations applied). Deletes only LsaGhlSync rows and lsaghl.* settings in that local database.
 */
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "")) { console.error("Refusing: DATABASE_URL must point at localhost."); process.exit(1); }
import assert from "node:assert/strict";
import { dbStore, lsaGhlNote, lsaGhlRecheck, lsaGhlResolve, lsaGhlReviewList } from "../server";
import { db } from "../../db";
import { runSync, type GhlApi } from "../run";
import { duplicateId, ghlFindDuplicate } from "../../highlevel";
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
  assert.equal(await s.saveProgress(lead("L1"), "intruder", { inflight: null }), false);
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
  const row = (id: string) => db.lsaGhlSync.findUnique({ where: { lsaLeadId: id } });
  const age = (id: string, mins = 120) => db.$executeRawUnsafe(`UPDATE "LsaGhlSync" SET "updatedAt" = now() - interval '${mins} minutes' WHERE "lsaLeadId" = '${id}'`);
  const ACC = "1234567890";

  // ── Lock renewal: holder renews (updatedAt moves), a run that lost it can't, and stops.
  assert.equal(await s.acquireLock("A", 600_000), true);
  await db.$executeRaw`UPDATE "Setting" SET "updatedAt" = now() - interval '9 minutes' WHERE key = 'lsaghl.lock'`;
  assert.equal(await s.renewLock("A"), true);
  assert.equal(await s.acquireLock("B", 600_000), false); // renewed, so not stale
  await db.$executeRaw`UPDATE "Setting" SET "updatedAt" = now() - interval '11 minutes' WHERE key = 'lsaghl.lock'`;
  assert.equal(await s.acquireLock("B", 600_000), true);
  assert.equal(await s.renewLock("A"), false);
  await s.releaseLock("A"); assert.equal(await s.renewLock("B"), true); await s.releaseLock("B");
  console.log("ok lock renewal / takeover");

  // ── Still-live run after stale recovery: A's late calls change nothing on B's row and report false.
  await s.claim(lead("R1"), "A"); await age("R1"); await s.sweep(60 * 60_000);
  assert.equal((await row("R1"))!.status, "failed");
  assert.ok(await s.claim(lead("R1"), "B"));
  assert.equal(await s.saveProgress(lead("R1"), "A", { ghlContactId: "zzz", owned: true }), false);
  assert.equal(await s.finish(lead("R1"), "A", "in_ghl", "late A", "zzz"), false);
  assert.equal(await s.markFailed(lead("R1"), "A", "late A", true), false);
  let r = (await row("R1"))!; assert.deepEqual([r.status, r.claimedBy, r.ghlContactId, r.owned], ["pending", "B", null, false]);
  assert.equal(await s.finish(lead("R1"), "B", "missing_in_ghl", "B"), true);
  console.log("ok still-live run after stale recovery");

  // ── Account-scoped sweep: another account's stale row is left alone.
  await db.lsaGhlSync.create({ data: { lsaLeadId: "X1", accountId: "999", status: "pending", claimedBy: "other" } }); await age("X1");
  await s.sweep(60 * 60_000);
  assert.equal((await row("X1"))!.status, "pending");
  assert.equal((await dbStore("999").sweep(60 * 60_000)).retryIds.includes("X1"), true);
  console.log("ok account-scoped sweep");

  // ── Retry order: least recently tried first, capped at 200; a claim moves a lead to the back.
  await db.lsaGhlSync.deleteMany({});
  await db.lsaGhlSync.createMany({ data: Array.from({ length: 250 }, (_, i) => ({ lsaLeadId: String(100000 + i), accountId: ACC, status: "failed" })) });
  await db.$executeRaw`UPDATE "LsaGhlSync" SET "updatedAt" = now() - (CAST("lsaLeadId" AS int) - 100000) * interval '1 minute'`; // higher id = older
  let ids = (await s.sweep(60 * 60_000)).retryIds;
  assert.equal(ids.length, 200); assert.equal(ids[0], "100249"); assert.ok(!ids.includes("100000"));
  for (const id of ids) await s.markFailed(lead(id), "none", "x", false); // no-op (not claimed): order unchanged
  for (const id of ids) { await s.claim(lead(id), "T"); await s.markFailed(lead(id), "T", "again", false); } // tried now
  ids = (await s.sweep(60 * 60_000)).retryIds;
  assert.equal(ids[0], "100049"); assert.ok(ids.includes("100000")); // the 50 never tried come first
  console.log("ok retry order (no starvation)");
  await db.lsaGhlSync.deleteMany({});

  // ── markSkipped on a failed row (wiped out later): no progress → skipped; progress → review; others untouched.
  await db.lsaGhlSync.createMany({ data: [{ lsaLeadId: "W1", accountId: ACC, status: "failed" }, { lsaLeadId: "W2", accountId: ACC, status: "failed", ghlContactId: "c1", owned: true },
    { lsaLeadId: "W3", accountId: ACC, status: "needs_review", reason: "person" }] });
  for (const id of ["W1", "W2", "W3"]) await s.markSkipped(lead(id), "wiped out");
  assert.deepEqual([(await row("W1"))!.status, (await row("W2"))!.status, (await row("W3"))!.status], ["skipped", "needs_review", "needs_review"]);
  assert.equal((await row("W3"))!.reason, "person");
  assert.equal(await s.markUnreadable(["W1", "W4"], "gone"), 0); // only failed rows
  await db.lsaGhlSync.create({ data: { lsaLeadId: "W5", accountId: ACC, status: "failed" } });
  assert.equal(await s.markUnreadable(["W5"], "gone"), 1); assert.equal((await row("W5"))!.status, "needs_review");
  console.log("ok skipped / unreadable failed rows");

  // ── A person's decisions and notes vs every store call.
  await db.lsaGhlSync.deleteMany({});
  for (const st of ["needs_review", "missing_in_ghl", "gave_up", "in_ghl"]) await db.lsaGhlSync.create({ data: { lsaLeadId: `H_${st}`, accountId: ACC, status: st, reason: "run" } });
  assert.deepEqual(await lsaGhlResolve("H_needs_review", "  called her,   booked  ", "owner1"), { ok: true });
  assert.equal((await lsaGhlResolve("H_in_ghl", "x", "owner1")).ok, false); // only review items can be closed
  r = (await row("H_needs_review"))!; assert.deepEqual([r.status, r.reviewNote, r.reviewedById], ["resolved", "called her, booked", "owner1"]);
  await age("H_needs_review");
  for (const id of ["H_needs_review"]) {
    assert.equal(await s.claim(lead(id), "C"), null);
    assert.equal(await s.finish(lead(id), "C", "in_ghl", "x"), false); assert.equal(await s.markFailed(lead(id), "C", "x", false), false);
    assert.equal(await s.saveProgress(lead(id), "C", { owned: true }), false); await s.markSkipped(lead(id), "x");
  }
  await s.sweep(60 * 60_000);
  assert.ok((await s.handled(["H_needs_review"])).has("H_needs_review"));
  r = (await row("H_needs_review"))!; assert.deepEqual([r.status, r.reviewNote, r.owned], ["resolved", "called her, booked", false]);
  // Note-only edit while a run holds the lead: the run's finish keeps the person's note.
  await s.claim(lead("N1"), "A");
  assert.deepEqual(await lsaGhlNote("N1", "office is calling", "owner1"), { ok: true });
  assert.equal((await lsaGhlResolve("N1", "x", "owner1")).ok, false); // refused while a run holds it
  assert.equal(await s.finish(lead("N1"), "A", "missing_in_ghl", "not in GoHighLevel"), true);
  r = (await row("N1"))!; assert.deepEqual([r.status, r.reviewNote], ["missing_in_ghl", "office is calling"]);
  // Status changed by a person while a run holds it: the run's late calls change nothing.
  await s.claim(lead("N2"), "A");
  await db.lsaGhlSync.update({ where: { lsaLeadId: "N2" }, data: { status: "resolved", reviewNote: "by hand" } });
  assert.equal(await s.finish(lead("N2"), "A", "in_ghl", "run"), false); assert.equal(await s.markFailed(lead("N2"), "A", "run", false), false);
  assert.equal((await row("N2"))!.status, "resolved");
  console.log("ok person decisions / notes never overwritten");

  // ── Full review-mode runs over legacy rows, with a fake GoHighLevel that records every call.
  await db.lsaGhlSync.deleteMany({}); await db.setting.deleteMany({ where: { key: { startsWith: "lsaghl." } } });
  const calls: string[] = [];
  const fake: GhlApi = {
    findContacts: async (p) => { calls.push("find"); return { byPhone: p.phone === "+14805550104" ? "old1" : null, byEmail: null }; },
    createContact: async () => { calls.push("create"); return { contactId: "new" }; },
    addTags: async () => { calls.push("tags"); }, addNote: async () => { calls.push("note"); },
  };
  const L = (id: string, phone: string) => ({ localServicesLead: { id, resourceName: `customers/1/localServicesLeads/${id}`, leadType: "PHONE_CALL", leadStatus: "NEW", contactDetails: { phoneNumber: phone, consumerName: "Test Person" }, creationDateTime: "2026-12-16 09:00:00" } });
  const rows = [L("7001", "+14805550101"), L("7002", "+14805550102"), L("7003", "+14805550104"), L("7004", "+14805550105")];
  await db.lsaGhlSync.createMany({ data: [
    { lsaLeadId: "7001", accountId: ACC, status: "failed", ghlContactId: "c77", owned: true },             // F1: owned, tags/note not done
    { lsaLeadId: "7002", accountId: ACC, status: "failed", ghlContactId: "c78", owned: true, tagsAdded: true }, // note not done
    { lsaLeadId: "7004", accountId: ACC, status: "missing_in_ghl", reviewNote: "keep me" },
  ] });
  assert.deepEqual(await lsaGhlRecheck("7004", "owner1"), { ok: true });
  const run = (writeMode?: "off" | "create_new") => runSync({ ads: async (q) => (q.includes("IN (") ? [] : rows), ghl: fake, crm: async () => 0, store: s },
    { now: new Date("2026-12-17T05:00:00Z"), timeZone: "America/Phoenix", days: 2, sleep: async () => {}, config: { locationId: "loc", tags: ["lsa lead"], source: "Google LSA" }, writeMode });
  const res = await run();
  assert.deepEqual(calls.filter((c) => c !== "find"), []);
  assert.deepEqual([(await row("7001"))!.status, (await row("7002"))!.status, (await row("7003"))!.status, (await row("7004"))!.status], ["needs_review", "needs_review", "in_ghl", "missing_in_ghl"]);
  assert.equal((await row("7004"))!.reviewNote, "keep me");
  assert.equal(res.review, 2);
  // Even if a later build passed create_new, stored progress is never continued.
  await db.lsaGhlSync.updateMany({ where: { lsaLeadId: { in: ["7001", "7002"] } }, data: { status: "failed" } });
  calls.length = 0; await run("create_new");
  assert.deepEqual(calls, []); assert.equal((await row("7001"))!.status, "needs_review");
  const list = await lsaGhlReviewList(); assert.ok(list.some((x) => x.lsaLeadId === "7001"));
  console.log("ok review-mode run over legacy rows: 0 GoHighLevel writes");

  // ── GoHighLevel answers (fetch replaced; nothing leaves this machine).
  assert.equal(duplicateId({}), null); assert.equal(duplicateId({ contact: null }), null); assert.equal(duplicateId({ contact: { id: "abc" } }), "abc");
  for (const bad of [{ contact: { id: 5 } }, { contact: {} }, { contact: "abc" }, { contact: [] }, { contact: { id: " " } }]) assert.throws(() => duplicateId(bad));
  const realFetch = globalThis.fetch; process.env.GHL_TOKEN = "test-token-not-real"; process.env.GHL_LOCATION_ID = "loc_test";
  const answer = (body: string, status = 200) => { globalThis.fetch = (async () => new Response(body, { status, headers: { "content-type": "application/json" } })) as typeof fetch; };
  try {
    answer("<html>gateway</html>"); await assert.rejects(ghlFindDuplicate({ phone: "+14805550101" }), /couldn't be read/);
    answer("[]"); await assert.rejects(ghlFindDuplicate({ phone: "+14805550101" }), /couldn't be read/);
    answer('{"contact":{"id":7}}'); await assert.rejects(ghlFindDuplicate({ phone: "+14805550101" }), /couldn't be read/);
    answer("{}"); assert.equal(await ghlFindDuplicate({ phone: "+14805550101" }), null);
    answer('{"contact":{"id":"c9"}}'); assert.equal(await ghlFindDuplicate({ phone: "+14805550101" }), "c9");
    answer('{"message":"busy"}', 503); await assert.rejects(ghlFindDuplicate({ phone: "+14805550101" }), /HighLevel 503/);
  } finally { globalThis.fetch = realFetch; delete process.env.GHL_TOKEN; delete process.env.GHL_LOCATION_ID; }
  console.log("ok GoHighLevel lookup answers: odd answers throw, never 'not found'");

  await db.lsaGhlSync.deleteMany({}); await db.setting.deleteMany({ where: { key: { startsWith: "lsaghl." } } });
  console.log("DB store checks passed (local Postgres)");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
