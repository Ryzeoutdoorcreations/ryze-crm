// Siro: which appointment an unlinked recording belongs to, and the Start recording deep link (src/lib/siro-match.ts).
// David 2026-12-20: link only when the match is unambiguous; ambiguous or unmatched recordings stay unlinked.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchRecording, parseUserMap, siroRecordUrl, type MatchAppointment } from "../src/lib/siro-match";

const at = (hhmm: string) => new Date(`2026-12-19T${hhmm}:00-07:00`);
const appt = (id: string, start: string, end: string, rep: string | null, extra: Partial<MatchAppointment> = {}): MatchAppointment =>
  ({ id, startAt: at(start), endAt: at(end), status: "confirmed", assignedToId: rep, ...extra });

test("one appointment for the rep around the recording time links", () => {
  const r = matchRecording({ recordedAt: at("10:49"), repId: "jordan", appointments: [appt("boothe", "10:30", "12:00", "jordan"), appt("other", "10:30", "12:00", "sam")] });
  assert.deepEqual(r, { ok: true, appointmentId: "boothe" });
});

test("the window: up to an hour early, up to an hour after the end", () => {
  const list = [appt("a", "10:00", "11:30", "jordan")];
  assert.equal(matchRecording({ recordedAt: at("09:00"), repId: "jordan", appointments: list }).ok, true, "exactly 60 min early");
  assert.equal(matchRecording({ recordedAt: at("08:59"), repId: "jordan", appointments: list }).ok, false, "61 min early");
  assert.equal(matchRecording({ recordedAt: at("12:30"), repId: "jordan", appointments: list }).ok, true, "60 min after the end");
  assert.equal(matchRecording({ recordedAt: at("12:31"), repId: "jordan", appointments: list }).ok, false, "61 min after the end");
});

test("two of the rep's appointments around that time is ambiguous: no link", () => {
  const r = matchRecording({ recordedAt: at("12:15"), repId: "jordan", appointments: [appt("a", "10:00", "11:30", "jordan"), appt("b", "12:30", "14:00", "jordan")] });
  assert.deepEqual(r, { ok: false, reason: "ambiguous", candidates: 2 });
});

test("double-booked rep (overlapping appointments) is ambiguous: no link", () => {
  const r = matchRecording({ recordedAt: at("10:05"), repId: "jordan", appointments: [appt("a", "10:00", "11:30", "jordan"), appt("b", "10:00", "11:30", "jordan")] });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.reason, "ambiguous");
});

test("no appointment for the rep at that time: no link, even if another rep has one", () => {
  const r = matchRecording({ recordedAt: at("15:00"), repId: "jordan", appointments: [appt("a", "10:00", "11:30", "jordan"), appt("b", "14:30", "16:00", "sam")] });
  assert.deepEqual(r, { ok: false, reason: "no_match", candidates: 0 });
});

test("unknown rep never links, even with only one appointment in the window", () => {
  const r = matchRecording({ recordedAt: at("10:49"), repId: null, appointments: [appt("boothe", "10:30", "12:00", "jordan")] });
  assert.deepEqual(r, { ok: false, reason: "rep_unknown", candidates: 1 });
});

test("no recording time never links", () => {
  assert.deepEqual(matchRecording({ recordedAt: null, repId: "jordan", appointments: [appt("a", "10:00", "11:30", "jordan")] }), { ok: false, reason: "no_time", candidates: 0 });
  assert.equal(matchRecording({ recordedAt: new Date("nope"), repId: "jordan", appointments: [appt("a", "10:00", "11:30", "jordan")] }).ok, false);
});

test("cancelled appointments don't count, so the live one wins", () => {
  const r = matchRecording({ recordedAt: at("10:49"), repId: "jordan", appointments: [appt("old", "10:30", "12:00", "jordan", { status: "cancelled" }), appt("new", "10:30", "12:00", "jordan")] });
  assert.deepEqual(r, { ok: true, appointmentId: "new" });
});

test("a rep riding along (shadow) matches that appointment", () => {
  const r = matchRecording({ recordedAt: at("10:49"), repId: "newbie", appointments: [appt("boothe", "10:30", "12:00", "jordan", { shadowIds: ["newbie"] })] });
  assert.deepEqual(r, { ok: true, appointmentId: "boothe" });
});

test("Start recording link uses Siro's documented format", () => {
  const u = new URL(siroRecordUrl({ id: "appt_1", title: "Sales appointment: Boyd & Bev Boothe" }, " conn-123 "));
  assert.equal(u.origin + u.pathname, "https://app.siro.ai/record");
  assert.equal(u.searchParams.get("action"), "start");
  assert.equal(u.searchParams.get("title"), "Sales appointment: Boyd & Bev Boothe");
  assert.equal(u.searchParams.get("integrationConnectionId"), "conn-123");
  assert.deepEqual(JSON.parse(u.searchParams.get("crmObjects")!), [{ objectType: "Engagement", objectId: "appt_1" }]);
  assert.match(siroRecordUrl({ id: "appt_1" }, "conn-123"), /crmObjects=%5B%7B%22objectType%22%3A%22Engagement%22/, "crmObjects is URL-encoded");
});

test("without a connection ID the link still starts a recording, just without crmObjects", () => {
  const u = new URL(siroRecordUrl({ id: "appt_1" }, ""));
  assert.equal(u.searchParams.get("action"), "start");
  assert.equal(u.searchParams.has("crmObjects"), false);
  assert.equal(u.searchParams.has("integrationConnectionId"), false);
});

test("user map survives bad saved values", () => {
  assert.deepEqual(parseUserMap('{"s1":"u1"}'), { s1: "u1" });
  assert.deepEqual(parseUserMap(""), {});
  assert.deepEqual(parseUserMap("not json"), {});
  assert.deepEqual(parseUserMap("[1,2]"), {});
});
