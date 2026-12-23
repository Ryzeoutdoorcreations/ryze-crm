import { test } from "node:test";
import assert from "node:assert/strict";
import { canHostMeetings, emptyLongEnough, linesToText, meetingAccess, parseVtt, readRecap, realDay } from "../src/lib/meetings-core";

test("who can set meetings up", () => {
  for (const r of ["owner", "sales_rep", "office", "production_manager"]) assert.equal(canHostMeetings(r), true, r);
  for (const r of ["installer", "pergola_installer", "event_staff", "", null, undefined]) assert.equal(canHostMeetings(r), false, String(r));
});

test("who sees what", () => {
  const m = { hostId: "h", status: "ended", shareRecording: false, recapSentAt: null as Date | null, invites: [{ userId: "a" }] };
  const all = { view: true, manage: true, transcript: true, recap: true };
  assert.deepEqual(meetingAccess({ id: "h", roleKey: "sales_manager" }, m), all);
  assert.deepEqual(meetingAccess({ id: "boss", roleKey: "owner" }, m), all);
  assert.deepEqual(meetingAccess({ id: "a", roleKey: "sales_rep" }, m), { view: true, manage: false, transcript: false, recap: false });
  assert.deepEqual(meetingAccess({ id: "a", roleKey: "sales_rep" }, { ...m, shareRecording: true, recapSentAt: new Date() }), { view: true, manage: false, transcript: true, recap: true });
  // Not invited: nothing, even an Admin, even when the transcript is shared.
  assert.deepEqual(meetingAccess({ id: "z", roleKey: "general_manager" }, { ...m, shareRecording: true, recapSentAt: new Date() }), { view: false, manage: false, transcript: false, recap: false });
});

test("transcripts: both speaker styles, joined lines, odd bits", () => {
  const vtt = "\uFEFFWEBVTT\r\n\r\nNOTE made by a machine\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000\r\n<v David Ponce>Morning everyone.\r\n\r\n2\r\n00:03.500 --> 00:05.000\r\n<v David Ponce>Let's start &amp; go fast.</v>\r\n\r\n00:00:06.000 --> 00:00:08.000 align:start\r\n<v>Trent Lee:</v>Pavers are\r\nlate at the Smiths.\r\n\r\n00:00:09.000 --> 00:00:10.000\r\nNo name here\r\n\r\n00:00:11.000 --> 00:00:12.000\r\n<v Matt> </v>\r\n";
  assert.equal(linesToText(parseVtt(vtt)), "David Ponce: Morning everyone. Let's start & go fast.\nTrent Lee: Pavers are late at the Smiths.\nSomeone: No name here");
  assert.deepEqual(parseVtt("WEBVTT\n\n"), []);
});

test("Onyx's answer is checked", () => {
  const known = { people: new Set(["u1", "u2"]), channels: new Set(["c1"]) };
  const r = readRecap("Here it is:\n```json\n" + JSON.stringify({ summary: " All good. ", topics: [{ title: "Turf", points: ["a", 5, ""] }, { points: [] }], decisions: ["Go", null], questions: "none",
    actions: [{ title: "Call Moon Valley", detail: "", people: ["u1", "u1", "made-up"], due: "2026-12-28" }, { title: "", people: ["u1"] }, { title: "Bad date", people: [], due: "2026-02-31" }],
    plans: [{ channelId: "c1", body: "Do it" }, { channelId: "c1", body: "Twice" }, { channelId: "nope", body: "x" }] }) + "\n```", known);
  assert.deepEqual(r.recap, { summary: "All good.", topics: [{ title: "Turf", points: ["a"] }], decisions: ["Go"], questions: [], plans: [{ channelId: "c1", body: "Do it" }] });
  assert.deepEqual(r.actions, [{ title: "Call Moon Valley", detail: null, dueDay: "2026-12-28", assigneeIds: ["u1"] }, { title: "Bad date", detail: null, dueDay: null, assigneeIds: [] }]);
  assert.throws(() => readRecap("Sorry, I can't.", known));
  assert.throws(() => readRecap('{"actions":[]}', known), /summary/);
  assert.equal(realDay("2028-02-29"), true);
  assert.equal(realDay("2026-02-29"), false);
});

test("an empty room ends the meeting only after five minutes, and not before it gets going", () => {
  const startAt = new Date("2026-12-28T16:00:00Z"), at = (m: number) => new Date(startAt.getTime() + m * 60_000);
  assert.equal(emptyLongEnough({ startAt, emptySince: null }, at(60)), false);
  assert.equal(emptyLongEnough({ startAt, emptySince: at(30) }, at(34)), false);
  assert.equal(emptyLongEnough({ startAt, emptySince: at(30) }, at(35)), true);
  assert.equal(emptyLongEnough({ startAt, emptySince: at(-10) }, at(5)), false); // someone looked in early
});
