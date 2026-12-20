// Local-database test for Siro recordings (src/lib/siro.ts handleSiroEvent) against a pretend Siro server: a processed but
// unlinked recording is linked to the rep's appointment ONLY when exactly one fits (David 2026-12-20); ambiguous, unmatched,
// unknown-rep and no-connection-ID recordings stay unlinked and nothing is saved. Also: reps are learned from recordings
// Siro linked itself, a refused link saves nothing, and the later "linked" event doesn't add a second Activity entry.
// No real Siro call is made. Refuses to run against anything but a local database; cleans up what it made.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/siro-db.test.ts
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const url = process.env.DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url);
const skip = !local && "needs a local DATABASE_URL";

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let refuseLink = false;
const recordings: Record<string, { createdAt: string; userId: string }> = {};
let server: Server;
let db: typeof import("../../src/lib/db").db;
let siro: typeof import("../../src/lib/siro");
const tag = `siro-test-${Date.now()}`;
const ids = { users: [] as string[], customers: [] as string[], appts: [] as string[] };
let savedSettings: { key: string; value: unknown }[] = [];
let jordan = "", sam = "", custA = "", custB = "";

const T = (hhmm: string) => new Date(`2026-11-03T${hhmm}:00-07:00`);
const setSetting = (key: string, v: string) => db.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
const unlinked = (recordingId: string, siroUserId = "siro-jordan") =>
  siro.handleSiroEvent({ eventType: "integrations.recordingProcessed", recordingId, siroUserId, recordingProcessed: true, recordingLinked: false, crm: null });
const links = () => calls.filter((c) => c.method === "PUT" && c.path.includes("/link"));
const saved = (rec: string) => db.callRecording.findUnique({ where: { siroRecordingId: rec } });

async function appt(customerId: string, rep: string, start: string, end: string, status = "confirmed") {
  const a = await db.appointment.create({ data: { type: "sales", status, startAt: T(start), endAt: T(end), customerId, assignedToId: rep } });
  ids.appts.push(a.id);
  return a.id;
}

before(async () => {
  if (!local) return;
  server = createServer((req, res) => {
    let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => {
      const path = req.url ?? ""; let body: { externalId?: string } | string | null = null; try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
      calls.push({ method: req.method ?? "", path, body });
      res.setHeader("content-type", "application/json");
      if (path.startsWith("/token")) return res.end(JSON.stringify({ access_token: "fake", expires_in: 3600 }));
      if (path.includes("/link")) {
        if (refuseLink) { res.statusCode = 422; return res.end(JSON.stringify({ error: "Engagement not found" })); }
        return res.end(JSON.stringify({ data: { id: "x", externalId: (body as { externalId?: string } | null)?.externalId, dataType: "ENGAGEMENT" } }));
      }
      const m = path.match(/\/fn\/core\/recordings\/([^?/]+)/);
      if (m) {
        const r = recordings[decodeURIComponent(m[1])];
        return res.end(JSON.stringify({ data: { id: m[1], userId: r?.userId, title: `Recording ${m[1]}`, createdAt: r?.createdAt, durationInMilliseconds: 3_600_000,
          links: { web: { self: `https://app.siro.ai/recordings/${m[1]}` } }, summary: [{ name: "Overview", content: "Test summary" }], entityExtractions: [], crm: null } }));
      }
      return res.end(JSON.stringify({ ok: true })); // engagement sync
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { SIRO_CLIENT_ID: "test", SIRO_CLIENT_SECRET: "test", SIRO_WEBHOOK_SECRET: "whsec_dGVzdA==",
    SIRO_AUTH_URL: `${base}/token`, SIRO_FUNCTIONS_URL: `${base}/fn`, SIRO_API_URL: `${base}/api` });
  db = (await import("../../src/lib/db")).db;
  siro = await import("../../src/lib/siro");
  savedSettings = await db.setting.findMany({ where: { key: { in: ["siro.integrationConnectionId", "siro.userMap", "integrations.state"] } }, select: { key: true, value: true } });
  await db.setting.deleteMany({ where: { key: "integrations.state" } }); // Siro switched on
  const role = await db.role.findFirstOrThrow({ where: { key: "sales_rep" } }).catch(() => db.role.findFirstOrThrow());
  for (const n of ["Jordan", "Sam"]) {
    const u = await db.user.create({ data: { name: `${n} ${tag}`, email: `${n.toLowerCase()}-${tag}@example.com`, passwordHash: "x", roleId: role.id } });
    ids.users.push(u.id);
  }
  [jordan, sam] = ids.users;
  for (const n of ["Boothe", "Other"]) {
    const c = await db.customer.create({ data: { displayName: `${n} ${tag}` } });
    ids.customers.push(c.id);
  }
  [custA, custB] = ids.customers;
});

beforeEach(async () => {
  if (!local) return;
  calls = []; refuseLink = false;
  await setSetting("siro.integrationConnectionId", "conn-test");
  await setSetting("siro.userMap", JSON.stringify({ "siro-jordan": jordan }));
  await db.appointment.updateMany({ where: { id: { in: ids.appts } }, data: { status: "cancelled" } }); // each test starts with no live appointments
});

after(async () => {
  if (!local) return;
  await db.callRecording.deleteMany({ where: { customerId: { in: ids.customers } } });
  await db.activity.deleteMany({ where: { customerId: { in: ids.customers } } });
  await db.appointment.deleteMany({ where: { id: { in: ids.appts } } });
  await db.customer.deleteMany({ where: { id: { in: ids.customers } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.setting.deleteMany({ where: { key: { in: ["siro.integrationConnectionId", "siro.userMap", "integrations.state"] } } });
  for (const s of savedSettings) await db.setting.create({ data: { key: s.key, value: s.value as string } });
  server?.closeAllConnections(); server?.close();
  await db.$disconnect();
});

test("unambiguous: links in Siro to the rep's appointment, saves the recording once", { skip, timeout: 20000 }, async () => {
  const id = await appt(custA, jordan, "10:30", "12:00");
  await appt(custB, sam, "10:30", "12:00"); // another rep at the same time doesn't make it ambiguous
  recordings["rec-clear"] = { createdAt: T("10:49").toISOString(), userId: "siro-jordan" };
  const r = await unlinked("rec-clear");
  assert.equal((r as { autoLinked?: string }).autoLinked, id);
  assert.equal(links().length, 1);
  assert.deepEqual(links()[0].body, { dataType: "ENGAGEMENT", externalId: id, integrationConnectionId: "conn-test", trigger: "EXTERNAL_API_LINK" });
  assert.ok(calls.some((c) => c.path.includes("/integrations/sync/engagements")), "appointment pushed to Siro before linking");
  const rec = await saved("rec-clear");
  assert.equal(rec?.appointmentId, id);
  assert.equal(rec?.customerId, custA);
  // Siro then sends the linked event: same recording, no second Activity entry.
  await siro.handleSiroEvent({ eventType: "integrations.recordingLinked", recordingId: "rec-clear", siroUserId: "siro-jordan", recordingProcessed: true, recordingLinked: true, crm: { engagement: { externalId: id } } });
  assert.equal(await db.activity.count({ where: { customerId: custA, type: "recording", body: { contains: "rec-clear" } } }), 1);
});

test("ambiguous (two of the rep's appointments fit): left unlinked, nothing saved", { skip, timeout: 20000 }, async () => {
  await appt(custA, jordan, "10:00", "11:30");
  await appt(custB, jordan, "12:30", "14:00");
  recordings["rec-amb"] = { createdAt: T("12:15").toISOString(), userId: "siro-jordan" };
  const r = await unlinked("rec-amb");
  assert.equal((r as { waiting?: boolean }).waiting, true);
  assert.match(String((r as { autoLink?: string }).autoLink), /more than one appointment/);
  assert.equal(links().length, 0);
  assert.equal(await saved("rec-amb"), null);
});

test("no appointment for the rep at that time: left unlinked", { skip, timeout: 20000 }, async () => {
  await appt(custA, jordan, "08:00", "09:00");
  await appt(custB, sam, "15:00", "16:30");
  recordings["rec-none"] = { createdAt: T("15:10").toISOString(), userId: "siro-jordan" };
  const r = await unlinked("rec-none");
  assert.match(String((r as { autoLink?: string }).autoLink), /no appointment for that rep/);
  assert.equal(links().length, 0);
  assert.equal(await saved("rec-none"), null);
});

test("cancelled appointment doesn't count: left unlinked", { skip, timeout: 20000 }, async () => {
  await appt(custA, jordan, "10:30", "12:00", "cancelled");
  recordings["rec-cxl"] = { createdAt: T("10:49").toISOString(), userId: "siro-jordan" };
  await unlinked("rec-cxl");
  assert.equal(links().length, 0);
  assert.equal(await saved("rec-cxl"), null);
});

test("unknown Siro user: left unlinked even with only one appointment around then", { skip, timeout: 20000 }, async () => {
  await appt(custA, jordan, "10:30", "12:00");
  recordings["rec-who"] = { createdAt: T("10:49").toISOString(), userId: "siro-stranger" };
  const r = await unlinked("rec-who", "siro-stranger");
  assert.match(String((r as { autoLink?: string }).autoLink), /doesn't know which rep/);
  assert.equal(links().length, 0);
  assert.equal(await saved("rec-who"), null);
});

test("no integration connection ID: skipped without calling Siro", { skip, timeout: 20000 }, async () => {
  await setSetting("siro.integrationConnectionId", "");
  await appt(custA, jordan, "10:30", "12:00");
  recordings["rec-noconn"] = { createdAt: T("10:49").toISOString(), userId: "siro-jordan" };
  const r = await unlinked("rec-noconn");
  assert.match(String((r as { autoLink?: string }).autoLink), /no integration connection ID/);
  assert.equal(calls.length, 0);
  assert.equal(await saved("rec-noconn"), null);
});

test("Siro refuses the link: nothing saved, answers 'left unlinked'", { skip, timeout: 20000 }, async () => {
  refuseLink = true;
  await appt(custA, jordan, "10:30", "12:00");
  recordings["rec-refused"] = { createdAt: T("10:49").toISOString(), userId: "siro-jordan" };
  const r = await unlinked("rec-refused");
  assert.match(String((r as { autoLink?: string }).autoLink), /left unlinked: Siro wouldn't link/);
  assert.equal(await saved("rec-refused"), null);
});

test("a rep is learned from a recording Siro linked itself, then their unlinked ones match", { skip, timeout: 20000 }, async () => {
  const first = await appt(custB, sam, "09:00", "10:00");
  recordings["rec-sam-linked"] = { createdAt: T("09:05").toISOString(), userId: "siro-sam" };
  await siro.handleSiroEvent({ eventType: "integrations.recordingLinked", recordingId: "rec-sam-linked", siroUserId: "siro-sam", recordingProcessed: true, recordingLinked: true, crm: { engagement: { externalId: first } } });
  const map = JSON.parse(String((await db.setting.findUnique({ where: { key: "siro.userMap" } }))?.value));
  assert.equal(map["siro-sam"], sam);
  const later = await appt(custA, sam, "13:00", "14:30");
  recordings["rec-sam-unlinked"] = { createdAt: T("13:20").toISOString(), userId: "siro-sam" };
  const r = await unlinked("rec-sam-unlinked", "siro-sam");
  assert.equal((r as { autoLinked?: string }).autoLinked, later);
});

test("processed + linked events still save as before; neither flag set still waits", { skip, timeout: 20000 }, async () => {
  const id = await appt(custA, jordan, "16:00", "17:00");
  recordings["rec-plain"] = { createdAt: T("16:05").toISOString(), userId: "siro-jordan" };
  assert.deepEqual(await siro.handleSiroEvent({ recordingId: "rec-plain", recordingProcessed: false, recordingLinked: true }), { waiting: true });
  const r = await siro.handleSiroEvent({ recordingId: "rec-plain", recordingProcessed: true, recordingLinked: true, crm: { engagement: { externalId: id } } });
  assert.equal((r as { saved?: boolean }).saved, true);
  assert.equal(links().length, 0, "Siro linked it already; RyzeOS doesn't link again");
});
