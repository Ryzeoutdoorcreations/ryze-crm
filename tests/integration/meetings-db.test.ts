// Local-database test for video meetings: scheduling, repeats, who may join, attendance, reminders, ending, collecting
// the recording and transcript, Onyx's draft, and sending it out (tasks + team plans, once each).
// Daily.co is a small stand-in server started here and Claude's answers are typed in, so nothing leaves this computer.
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/meetings-db.test.ts
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";

const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.DATABASE_URL ?? "");
const skip = !local && "needs a local DATABASE_URL";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.NETLIFY;
process.env.DAILY_API_KEY = "test-key";
process.env.AUTH_SECRET ??= "local-test-secret-1234567890";

let db: typeof import("../../src/lib/db").db;
let M: typeof import("../../src/lib/meetings");
let R: typeof import("../../src/lib/meetings-recap");
let server: Server;
const daily = { calls: [] as string[], tokens: [] as Record<string, unknown>[], rooms: new Set<string>(), present: 0, recordings: [] as object[], transcripts: [] as object[], failDelete: false };
const VTT = "WEBVTT\n\n00:01.000 --> 00:09.000\n<v>Test Host:</v>Rita, please call the Smiths about the paver color by Monday. Pete, order the gravel for the Jones job. We agreed to start every install at six in the morning from now on.\n\n00:10.000 --> 00:12.000\n<v>Test Rita:</v>Got it, I will.\n";

type S = Parameters<typeof M.scheduleMeeting>[0];
const people: Record<string, S> = {};
let channelId = "";
const RUN = `mt${Date.now()}`;
const ids: string[] = [];
const soon = (min: number) => new Date(Date.now() + min * 60_000);
const day = (n: number) => soon(n * 1440).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
const input = (over: object = {}) => ({ title: `${RUN} sales`, agenda: "Numbers", day: day(1), start: "09:00", end: "09:30", peopleIds: [people.rita.user.id, people.crew.user.id, people.host.user.id, "made-up"], record: true, shareRecording: false, ...over });
const notes = (who: S, like: string) => db.notification.count({ where: { userId: who.user.id, kind: "meeting", title: { contains: like } } });

before(async () => {
  if (!local) return;
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      const url = new URL(req.url!, "http://x"), path = url.pathname, j = body ? JSON.parse(body) : {};
      daily.calls.push(`${req.method} ${path}`);
      const send = (code: number, o: object) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (path === "/file.vtt") { res.end(VTT); return; }
      if (req.headers.authorization !== "Bearer test-key") return send(401, { error: "authentication-error" });
      if (path === "/rooms" && req.method === "POST") { if (daily.rooms.has(j.name)) return send(400, { error: "invalid-request-error", info: "a room named x already exists" }); assert.equal(j.privacy, "private"); daily.rooms.add(j.name); return send(200, { name: j.name, url: `https://t.daily.co/${j.name}` }); }
      if (path === "/meeting-tokens") { daily.tokens.push(j.properties); return send(200, { token: "tok" }); }
      if (path.endsWith("/presence")) return send(200, { total_count: daily.present, data: Array.from({ length: daily.present }, (_, i) => ({ id: `s${i}` })) });
      // Like the real one: a room only gets its own files (another ended meeting may be sitting in the local database).
      const own = (l: object[]) => ({ data: [...url.searchParams.values()].includes(`ryze-${ids[0]}`) ? l : [] });
      if (path === "/recordings") return send(200, own(daily.recordings));
      if (path === "/transcript") return send(200, own(daily.transcripts));
      if (path.startsWith("/transcript/") && path.endsWith("/access-link")) return send(200, { link: `http://127.0.0.1:${(server.address() as { port: number }).port}/file.vtt` });
      if (req.method === "DELETE") return daily.failDelete ? send(500, { error: "server-error" }) : send(200, { deleted: true });
      if (path.startsWith("/rooms/") && req.method === "GET") { const name = path.split("/")[2]; return send(200, { name, url: `https://t.daily.co/${name}` }); }
      return send(200, { sent: true });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.DAILY_API_BASE = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  db = (await import("../../src/lib/db")).db;
  M = await import("../../src/lib/meetings");
  R = await import("../../src/lib/meetings-recap");
  const roles = new Map((await db.role.findMany()).map((r) => [r.key, r.id]));
  for (const [k, role, name] of [["host", "sales_manager", "Test Host"], ["rita", "sales_rep", "Test Rita"], ["pete", "production_manager", "Test Pete"], ["crew", "installer", "Test Crew"], ["boss", "owner", "Test Boss"], ["admin", "general_manager", "Test Admin"]]) {
    const u = await db.user.create({ data: { name, email: `${RUN}-${k}@example.test`, passwordHash: "x", roleId: roles.get(role)! } });
    people[k] = { user: { id: u.id, name, role: { key: role } } };
  }
  channelId = (await db.chatChannel.create({ data: { kind: "channel", name: `${RUN}-production`, visibility: "private", createdById: people.host.user.id, members: { create: [people.host, people.pete].map((p) => ({ userId: p.user.id })) } } })).id;
});
after(async () => {
  if (!local) return;
  const users = Object.values(people).map((p) => p.user.id);
  await db.meeting.deleteMany({ where: { hostId: { in: users } } });
  await db.calendarEvent.deleteMany({ where: { createdById: { in: users } } });
  await db.task.deleteMany({ where: { createdById: { in: users } } });
  await db.chatChannel.deleteMany({ where: { id: channelId } });
  await db.auditLog.deleteMany({ where: { userId: { in: users } } });
  await db.pushLog.deleteMany({ where: { userId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
  server.close(); server.closeAllConnections();
});

test("schedule: invites real people, goes on the Calendar, crew can't host", { skip }, async () => {
  const m = await M.scheduleMeeting(people.host, input(), { mode: "once" });
  ids.push(m.id);
  const row = await db.meeting.findUniqueOrThrow({ where: { id: m.id }, include: { invites: true, event: { include: { people: true } } } });
  assert.deepEqual(row.invites.map((i) => i.userId).sort(), [people.rita.user.id, people.crew.user.id].sort());
  assert.equal(row.event!.people.length, 3);
  assert.equal(row.startAt.toISOString(), new Date(`${day(1)}T09:00:00-07:00`).toISOString());
  assert.equal(await notes(people.rita, RUN), 1);
  assert.equal(await notes(people.host, RUN), 0);
  await assert.rejects(M.scheduleMeeting(people.crew, input(), { mode: "once" }), /can join/);
  await assert.rejects(M.scheduleMeeting(people.host, input({ peopleIds: [people.host.user.id] }), { mode: "once" }), /at least one/);
  await assert.rejects(M.scheduleMeeting(people.host, input({ day: day(-1) }), { mode: "once" }), /passed/);
  const { eventScope } = await import("../../src/lib/calendar-items");
  const sees = (p: S) => db.calendarEvent.count({ where: { AND: [{ id: row.eventId! }, eventScope({ user: { id: p.user.id, role: { ownRecordsOnly: p.user.role.key === "sales_rep", key: p.user.role.key } } })] } });
  assert.deepEqual([await sees(people.rita), await sees(people.host), await sees(people.boss), await sees(people.admin), await sees(people.pete)], [1, 1, 1, 0, 0]);
});

test("repeats: change and cancel this one, or this and later", { skip }, async () => {
  const first = await M.scheduleMeeting(people.host, input({ title: `${RUN} weekly` }), { mode: "weekly", weekdays: [0, 1, 2, 3, 4, 5, 6], every: 1, until: day(5) });
  const all = () => db.meeting.findMany({ where: { seriesId: first.seriesId }, orderBy: { startAt: "asc" }, include: { invites: true } });
  const rows = await all();
  assert.equal(rows.length, 5);
  assert.equal(await notes(people.rita, "weekly"), 1); // one invite, not five
  await M.updateMeeting(people.host, rows[2].id, input({ title: `${RUN} later`, start: "10:00", end: "11:00", peopleIds: [people.pete.user.id] }), "following");
  const now = await all();
  assert.deepEqual(now.map((r) => r.title.split(" ")[1]), ["weekly", "weekly", "later", "later", "later"]);
  assert.equal(now[4].startAt.getTime(), rows[4].startAt.getTime() + 3600_000); // own date kept
  assert.deepEqual(now[3].invites.map((i) => i.userId), [people.pete.user.id]);
  await assert.rejects(M.cancelMeeting(people.rita, rows[0].id, "one"), /Only the host/);
  await M.cancelMeeting(people.host, rows[3].id, "following");
  assert.deepEqual((await all()).map((r) => r.status), ["scheduled", "scheduled", "scheduled", "cancelled", "cancelled"]);
  assert.equal(await db.calendarEvent.count({ where: { id: { in: rows.map((r) => r.eventId!) } } }), 3);
  await assert.rejects(M.joinMeeting(people.pete, rows[4].id), /cancelled/);
});

test("joining: invited people only, one room, recording starts, attendance", { skip }, async () => {
  const id = ids[0];
  await assert.rejects(M.joinMeeting(people.admin, id), /not invited/);
  const [a, b] = await Promise.all([M.joinMeeting(people.host, id), M.joinMeeting(people.rita, id)]); // both at once
  assert.equal(a.url, b.url);
  assert.deepEqual([a.manage, b.manage, a.startMuted], [true, false, false]);
  assert.ok(daily.tokens.every((t) => t.room_name === `ryze-${id}` && Number(t.exp) > Date.now() / 1000));
  assert.deepEqual(daily.tokens.map((t) => t.is_owner).sort(), [false, true]);
  await M.arrived(people.admin, id); // not invited: nothing happens
  assert.equal((await db.meeting.findUniqueOrThrow({ where: { id } })).status, "scheduled");
  assert.deepEqual(await M.arrived(people.rita, id), { recording: true });
  assert.ok(daily.calls.includes(`POST /rooms/ryze-${id}/recordings/start`) && daily.calls.includes(`POST /rooms/ryze-${id}/transcription/start`));
  const m = await db.meeting.findUniqueOrThrow({ where: { id }, include: { invites: true } });
  assert.equal(m.status, "live");
  assert.deepEqual(m.invites.filter((i) => i.joinedAt).map((i) => i.userId), [people.rita.user.id]);
  await M.ringPeople(people.host, id, [people.crew.user.id, people.admin.user.id]);
  assert.deepEqual([await notes(people.crew, "waiting for you"), await notes(people.admin, "waiting for you")], [1, 0]);
  await assert.rejects(M.updateMeeting(people.host, id, input(), "one"), /already started/);
  await assert.rejects(M.endForEveryone(people.rita, id), /Only the host/);
});

test("starting-soon alert goes once; an empty room ends by itself", { skip }, async () => {
  const m = await db.meeting.create({ data: { title: `${RUN} soon`, startAt: soon(9), endAt: soon(39), hostId: people.host.user.id, invites: { create: [{ userId: people.rita.user.id }] } } });
  await M.sweepStartingSoon(); await M.sweepStartingSoon();
  assert.deepEqual([await notes(people.rita, `${RUN} soon`), await notes(people.host, `${RUN} soon`)], [1, 1]);
  await db.meeting.update({ where: { id: m.id }, data: { status: "live", roomName: "r", startAt: soon(-40), record: false } });
  const live = async () => (await db.meeting.findUniqueOrThrow({ where: { id: m.id } }));
  daily.present = 1; await M.sweepEmptyRooms(); assert.equal((await live()).emptySince, null);
  daily.present = 0; await M.sweepEmptyRooms(); assert.ok((await live()).emptySince); assert.equal((await live()).status, "live");
  await M.sweepEmptyRooms(soon(6));
  const done = await live();
  assert.deepEqual([done.status, done.recapStatus, done.recordingsDone], ["ended", "skipped", true]); // not recorded: no recap
  assert.equal((await db.meeting.findUniqueOrThrow({ where: { id: ids[0] } })).status, "live"); // its start time is tomorrow, so it isn't cut off
});

test("after it ends: recording and transcript are collected, Onyx's draft waits for the host, Send goes out once", { skip }, async () => {
  const id = ids[0], get = () => db.meeting.findUniqueOrThrow({ where: { id } });
  daily.present = 2;
  await M.endForEveryone(people.host, id);
  assert.ok(daily.calls.includes(`POST /rooms/ryze-${id}/eject`));
  await assert.rejects(M.joinMeeting(people.rita, id), /has ended/);
  daily.recordings = [{ id: `${RUN}-rec`, start_ts: 1798000000, status: "in-progress" }];
  daily.transcripts = [{ transcriptId: "t1", status: "t_in_progress" }];
  await R.sweepRecaps();
  assert.deepEqual([(await get()).recapStatus, (await get()).recordingsDone], ["waiting", false]);
  daily.recordings = [{ id: `${RUN}-rec`, start_ts: 1798000000, status: "finished", duration: 1810 }];
  daily.transcripts = [{ transcriptId: "t1", status: "t_finished", isVttAvailable: true }];
  await R.sweepRecaps();
  let m = await get();
  assert.equal(m.recordingsDone, true);
  assert.match(m.transcript!, /^Test Host: Rita, please call/);
  assert.deepEqual([m.recapStatus, /API key/.test(m.recapError ?? "")], ["failed", true]); // no AI key here: says so instead of hanging

  await db.meeting.update({ where: { id }, data: { recapStatus: "writing" } });
  const q = (await R.recapRequest(id))!;
  assert.ok(q.user.includes(`${people.rita.user.id} | Test Rita | Sales Rep`) && q.user.includes(`#${RUN}-production (private)`));
  assert.ok(!q.user.includes("| Test Crew |")); // no Calendar, so no tasks
  assert.match(q.user, /Invited but didn't join: Test Crew/);
  const answer = { summary: "Installs start at six.", topics: [], decisions: ["Installs start at 6 AM"], questions: [], actions: [{ title: "Call the Smiths", detail: "Paver color", people: [people.rita.user.id], due: day(3) }, { title: "Order gravel", people: [people.pete.user.id, people.crew.user.id], due: null }, { title: "Think about it", people: [] }], plans: [{ channelId, body: "Installs start at 6 AM." }] };
  await R.finishRecap(id, JSON.stringify(answer));
  m = await get();
  assert.equal(m.recapStatus, "ready");
  assert.equal(await notes(people.host, "Recap ready"), 1);
  assert.equal(await db.task.count({ where: { title: "Call the Smiths", createdById: people.rita.user.id } }), 0); // nothing sent yet
  assert.equal(await db.chatMessage.count({ where: { channelId } }), 0);

  const draft = await db.meetingAction.findMany({ where: { meetingId: id }, orderBy: { order: "asc" } });
  assert.deepEqual(draft[1].assigneeIds, [people.pete.user.id]);
  const send = { summary: "Installs start at 6.", actions: draft.map((a) => ({ id: a.id, title: a.title, detail: a.detail, dueDay: a.dueDay, assigneeIds: a.assigneeIds })), plans: [{ channelId, body: "Installs start at 6 AM." }] };
  await assert.rejects(R.sendRecap(id, people.host.user.id, { ...send, plans: [{ channelId: "nope", body: "x" }] }), /can't post/);
  assert.equal((await get()).recapSentAt, null);
  const both = await Promise.allSettled([R.sendRecap(id, people.host.user.id, send), R.sendRecap(id, people.host.user.id, send)]); // double tap
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  const tasks = await db.task.findMany({ where: { createdById: { in: [people.rita.user.id, people.pete.user.id] } }, include: { assignees: true } });
  assert.deepEqual(tasks.map((t) => t.title).sort(), ["Call the Smiths", "Order gravel"]);
  assert.ok(tasks.every((t) => t.assignees.length === 1 && t.notes!.includes("video meeting")));
  assert.equal(await db.chatMessage.count({ where: { channelId, userId: people.host.user.id } }), 1);
  assert.equal(await db.notification.count({ where: { userId: people.rita.user.id, kind: "task" } }), 1);
  assert.equal(await notes(people.rita, "Recap:"), 1);

  // A send that broke half way: what already went out isn't repeated.
  await db.meeting.update({ where: { id }, data: { recapSentAt: null } });
  await R.sendRecap(id, people.host.user.id, send);
  assert.equal(await db.task.count({ where: { createdById: { in: [people.rita.user.id, people.pete.user.id] } } }), 2);
  assert.equal(await db.chatMessage.count({ where: { channelId } }), 1);
  assert.equal(await db.meetingAction.count({ where: { meetingId: id } }), 3);
});

test("a stuck breakdown is retried, then given up on", { skip }, async () => {
  const mk = (recapTries: number) => db.meeting.create({ data: { title: `${RUN} stuck`, startAt: soon(-90), endAt: soon(-60), endedAt: soon(-60), status: "ended", hostId: people.host.user.id, recapStatus: "writing", recapStartedAt: soon(-11), recapTries, recordingsDone: true } });
  const [a, b] = [await mk(1), await mk(3)];
  await R.sweepRecaps();
  assert.equal((await db.meeting.findUniqueOrThrow({ where: { id: a.id } })).recapStatus, "waiting");
  assert.equal((await db.meeting.findUniqueOrThrow({ where: { id: b.id } })).recapStatus, "failed");
  await db.meeting.update({ where: { id: a.id }, data: { recapStatus: "writing" } });
  await R.finishRecap(a.id, "not json");
  assert.equal((await db.meeting.findUniqueOrThrow({ where: { id: a.id } })).recapStatus, "waiting");
});

test("only the Owner deletes, and only once Daily erased the recording", { skip }, async () => {
  const id = ids[0];
  await assert.rejects(M.deleteMeeting(people.host, id), /Owner/);
  daily.failDelete = true;
  await assert.rejects(M.deleteMeeting(people.boss, id), /nothing was deleted/);
  assert.ok(await db.meeting.findUnique({ where: { id } }));
  daily.failDelete = false;
  await M.deleteMeeting(people.boss, id);
  assert.equal(await db.meeting.findUnique({ where: { id } }), null);
  assert.ok(daily.calls.includes(`DELETE /recordings/${RUN}-rec`) && daily.calls.includes("DELETE /transcript/t1"));
  assert.equal(await db.task.count({ where: { title: "Call the Smiths", createdById: people.rita.user.id } }), 1);
});
