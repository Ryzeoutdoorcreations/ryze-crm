/**
 * Video meetings (David 2026-12-23: "take over Zoom for our internal meetings"). Schedule or start one, invite teammates,
 * join from any phone, iPad or computer, and it's recorded by itself. The video runs on Daily.co (src/lib/daily.ts);
 * Onyx's breakdown and sending it out are in src/lib/meetings-recap.ts.
 *
 * Each meeting also has a CalendarEvent, so it shows on the Calendar (only for the people on it and the Owner) and goes
 * to their Google Calendar. The Meeting row is the one that counts; the event is a copy.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { ymd } from "./day-map";
import { notify } from "./notifications";
import { whenFrom, whenLabel } from "./calendar-items";
import { seriesDays, type Repeat } from "./time-off-repeat";
import { closeRoom, dailyReady, deleteRecording, deleteTranscript, ensureRoom, meetingToken, peopleIn, roomTranscripts, startCapture } from "./daily";
import { canHostMeetings, emptyLongEnough, meetingAccess, MUTE_AT } from "./meetings-core";

export type MeetingSession = { user: { id: string; name: string; role: { key: string } } };
const who = (s: MeetingSession) => ({ id: s.user.id, roleKey: s.user.role.key });
export const meetingUrl = (id: string) => `/meetings/${id}`;
const when = (m: { startAt: Date; endAt: Date }) => whenLabel({ ...m, allDay: false });

const INCLUDE = { host: { select: { id: true, name: true } }, invites: { include: { user: { select: { id: true, name: true, role: { select: { name: true } } } } }, orderBy: { user: { name: "asc" } } } } satisfies Prisma.MeetingInclude;

/** A meeting this person may open, with what they may do in it; null if it isn't theirs. */
export async function openMeeting(s: MeetingSession, id: string) {
  const m = await db.meeting.findUnique({ where: { id }, include: INCLUDE });
  if (!m) return null;
  const access = meetingAccess(who(s), m);
  return access.view ? { m, access } : null;
}
async function mustManage(s: MeetingSession, id: string) {
  const x = await openMeeting(s, id);
  if (!x?.access.manage) throw new Error("Only the host can do that.");
  return x.m;
}

/** Meetings this person is on (the Owner sees every one). */
const scope = (s: MeetingSession): Prisma.MeetingWhereInput =>
  s.user.role.key === "owner" ? {} : { OR: [{ hostId: s.user.id }, { invites: { some: { userId: s.user.id } } }] };

/** Still to come or going on now. A meeting nobody joined moves to Past an hour after it should have ended. */
export function upcomingMeetings(s: MeetingSession, now = new Date()) {
  return db.meeting.findMany({ where: { AND: [scope(s), { OR: [{ status: "live" }, { status: "scheduled", endAt: { gt: new Date(now.getTime() - 3600_000) } }] }] },
    orderBy: { startAt: "asc" }, take: 60, include: INCLUDE });
}
export function pastMeetings(s: MeetingSession, q = "", now = new Date()) {
  return db.meeting.findMany({ where: { AND: [scope(s), { OR: [{ status: "ended" }, { status: "scheduled", endAt: { lte: new Date(now.getTime() - 3600_000) } }] },
    ...(q ? [{ title: { contains: q, mode: "insensitive" as const } }] : [])] },
    orderBy: { startAt: "desc" }, take: 60, include: { ...INCLUDE, _count: { select: { recordings: { where: { ready: true } }, actions: true } } } });
}

/** Everyone who can be invited, by role. */
export async function teamByRole() {
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, email: { not: "appreview@ryzeos.net" } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } });
  const groups = new Map<string, { id: string; name: string }[]>();
  for (const p of people) groups.set(p.role.name, [...(groups.get(p.role.name) ?? []), { id: p.id, name: p.name }]);
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([role, members]) => ({ role, members }));
}

async function realPeople(ids: string[], hostId: string) {
  const rows = await db.user.findMany({ where: { id: { in: [...new Set(ids)].filter((x) => x && x !== hostId) }, active: true, deletedAt: null }, select: { id: true } });
  return rows.map((r) => r.id);
}

async function tell(ids: string[], title: string, body: string, id: string, by: string, url = meetingUrl(id)) {
  const to = ids.filter((x) => x !== by);
  if (to.length) await notify(to, "meeting", { title: title.slice(0, 120), body, url, tag: `meeting-${id}` }, { alert: "meeting", actorId: by }).catch((e) => console.error("meeting alert", e));
}

export type MeetingInput = { title: string; agenda: string; day: string; start: string; end: string; peopleIds: string[]; record: boolean; shareRecording: boolean };

const eventData = (m: { title: string; agenda: string | null; startAt: Date; endAt: Date }) => ({ title: m.title, notes: m.agenda, startAt: m.startAt, endAt: m.endAt, allDay: false, location: "Video meeting in RyzeOS" });

async function createOne(tx: Prisma.TransactionClient, data: { title: string; agenda: string | null; startAt: Date; endAt: Date; record: boolean; shareRecording: boolean }, hostId: string, people: string[], seriesId: string | null, now = false) {
  // Meetings have their own "starts in 10 minutes" alert, so the Calendar's evening-before one is marked as sent.
  const ev = await tx.calendarEvent.create({ data: { ...eventData(data), createdById: hostId, remindedAt: new Date(), people: { connect: [hostId, ...people].map((id) => ({ id })) } } });
  return tx.meeting.create({ data: { ...data, hostId, eventId: ev.id, seriesId, ...(now ? { remindedAt: new Date() } : {}), invites: { create: people.map((userId) => ({ userId })) } } });
}

export async function scheduleMeeting(s: MeetingSession, p: MeetingInput, repeat: Repeat) {
  if (!canHostMeetings(s.user.role.key)) throw new Error("Your login can join meetings but not set them up.");
  const title = p.title.trim().slice(0, 120);
  if (!title) throw new Error("Give the meeting a name.");
  const people = await realPeople(p.peopleIds, s.user.id);
  if (!people.length) throw new Error("Invite at least one person.");
  const days = repeat.mode === "once" ? [p.day] : seriesDays(p.day, repeat);
  const rows = days.map((day) => ({ title, agenda: p.agenda.trim().slice(0, 4000) || null, ...whenFrom({ day, allDay: false, start: p.start, end: p.end }), record: p.record, shareRecording: p.shareRecording }));
  if (rows[0].endAt.getTime() < Date.now()) throw new Error("That time has already passed.");
  const seriesId = rows.length > 1 ? `meet_${randomUUID()}` : null;
  const made = await db.$transaction(async (tx) => { const out = []; for (const r of rows) out.push(await createOne(tx, r, s.user.id, people, seriesId)); return out; }, { timeout: 25_000 });
  await audit(s.user.id, "meeting", made[0].id, "create", { people: people.length, days: made.length });
  await tell(people, `📹 Video meeting: ${title}`, `${s.user.name} invited you: ${when(made[0])}${made.length > 1 ? `, and ${made.length - 1} more after that` : ""}.`, made[0].id, s.user.id);
  return made[0];
}

/** Meet now: starts right away and rings everyone picked. */
export async function meetNow(s: MeetingSession, p: { title: string; peopleIds: string[]; record: boolean }) {
  if (!canHostMeetings(s.user.role.key)) throw new Error("Your login can join meetings but not start them.");
  const people = await realPeople(p.peopleIds, s.user.id);
  if (!people.length) throw new Error("Pick who to call.");
  if (!(await dailyReady())) throw new Error(NOT_SET_UP);
  const startAt = new Date();
  const title = p.title.trim().slice(0, 120) || `${s.user.name.split(/\s+/)[0]}'s meeting`;
  const m = await db.$transaction((tx) => createOne(tx, { title, agenda: null, startAt, endAt: new Date(startAt.getTime() + 30 * 60_000), record: p.record, shareRecording: false }, s.user.id, people, null, true));
  await audit(s.user.id, "meeting", m.id, "create", { people: people.length, now: true });
  await tell(people, `📹 ${s.user.name} is calling a meeting`, `${title}. Tap to join now.`, m.id, s.user.id);
  return m;
}

export type EditScope = "one" | "following";
async function seriesFrom(m: { id: string; seriesId: string | null; startAt: Date }, scope: EditScope) {
  if (!m.seriesId || scope === "one") return db.meeting.findMany({ where: { id: m.id, status: "scheduled" }, include: { invites: true } });
  return db.meeting.findMany({ where: { seriesId: m.seriesId, status: "scheduled", startAt: { gte: m.startAt } }, orderBy: { startAt: "asc" }, include: { invites: true } });
}

/** Changes a meeting that hasn't started. "This and later" keeps each one's own date. */
export async function updateMeeting(s: MeetingSession, id: string, p: MeetingInput, scope: EditScope) {
  const cur = await mustManage(s, id);
  if (cur.status !== "scheduled") throw new Error("This meeting already started, so it can't be changed.");
  const title = p.title.trim().slice(0, 120);
  if (!title) throw new Error("Give the meeting a name.");
  const people = await realPeople(p.peopleIds, cur.hostId);
  if (!people.length) throw new Error("Invite at least one person.");
  const rows = await seriesFrom(cur, scope);
  const later = rows.length > 1;
  let first = { startAt: cur.startAt, endAt: cur.endAt };
  await db.$transaction(async (tx) => {
    for (const r of rows) {
      const w = whenFrom({ day: later ? ymd(r.startAt) : p.day, allDay: false, start: p.start, end: p.end });
      if (r.id === id) first = w;
      const moved = r.startAt.getTime() !== w.startAt.getTime();
      const data = { title, agenda: p.agenda.trim().slice(0, 4000) || null, ...w };
      await tx.meeting.update({ where: { id: r.id }, data: { ...data, record: p.record, shareRecording: p.shareRecording, ...(moved ? { remindedAt: null } : {}),
        invites: { deleteMany: { userId: { notIn: people } }, createMany: { data: people.map((userId) => ({ userId })), skipDuplicates: true } } } });
      if (r.eventId) await tx.calendarEvent.update({ where: { id: r.eventId }, data: { ...eventData(data), people: { set: [cur.hostId, ...people].map((x) => ({ id: x })) } } });
    }
  }, { timeout: 25_000 });
  await audit(s.user.id, "meeting", id, "update", { days: rows.length });
  const had = new Set(cur.invites.map((i) => i.userId)), has = new Set(people);
  const moved = cur.startAt.getTime() !== first.startAt.getTime() || cur.endAt.getTime() !== first.endAt.getTime();
  await Promise.all([
    tell(people.filter((x) => !had.has(x)), `📹 Video meeting: ${title}`, `${s.user.name} invited you: ${when(first)}.`, id, s.user.id),
    moved ? tell(people.filter((x) => had.has(x)), `🔁 Meeting moved: ${title}`, `Now ${when(first)}${later ? ", and the ones after it" : ""}.`, id, s.user.id) : null,
    tell([...had].filter((x) => !has.has(x)), `➖ Taken off: ${title}`, `You don't need to join ${title} (${when(first)}).`, id, s.user.id, "/meetings"),
  ]);
}

export async function cancelMeeting(s: MeetingSession, id: string, scope: EditScope) {
  const cur = await mustManage(s, id);
  if (cur.status !== "scheduled") throw new Error("This meeting already started, so it can't be cancelled.");
  const rows = await seriesFrom(cur, scope);
  await db.$transaction([
    db.meeting.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { status: "cancelled" } }),
    db.calendarEvent.deleteMany({ where: { id: { in: rows.flatMap((r) => r.eventId ?? []) } } }),
  ]);
  await audit(s.user.id, "meeting", id, "cancel", { days: rows.length });
  if (cur.endAt.getTime() > Date.now())
    await tell(cur.invites.map((i) => i.userId), `❌ Meeting cancelled: ${cur.title}`, `${s.user.name} cancelled ${when(cur)}${rows.length > 1 ? ` and the ${rows.length - 1} after it` : ""}.`, id, s.user.id, "/meetings");
}

/** Owner only: erases a past meeting for good, with its recording and transcript at Daily. Tasks already sent stay. */
export async function deleteMeeting(s: MeetingSession, id: string) {
  if (s.user.role.key !== "owner") throw new Error("Only the Owner can delete a meeting.");
  const m = await db.meeting.findUnique({ where: { id }, include: { recordings: true } });
  if (!m) return;
  if (m.status === "live") throw new Error("End the meeting first.");
  // If Daily can't erase a file, keep the meeting so the recording isn't left behind with nothing pointing at it.
  const gone = (e: unknown) => { if ((e as { status?: number }).status !== 404) throw e; };
  try {
    for (const r of m.recordings) await deleteRecording(r.id).catch(gone);
    if (m.roomName && m.record) for (const t of await roomTranscripts(m.roomName)) if (t.status !== "t_deleted") await deleteTranscript(t.transcriptId).catch(gone);
  } catch (e) { console.error("meeting delete", e); throw new Error("Daily couldn't delete the recording, so nothing was deleted. Try again in a minute."); }
  await db.$transaction([db.meeting.delete({ where: { id } }), ...(m.eventId ? [db.calendarEvent.deleteMany({ where: { id: m.eventId } })] : [])]);
  await audit(s.user.id, "meeting", id, "delete", { title: m.title });
}

// ───────────── Joining ─────────────

export const NOT_SET_UP = "Video isn't connected yet. The Owner can connect it in Settings › Integrations › Video meetings.";

/** A pass into the meeting's room. */
export async function joinMeeting(s: MeetingSession, id: string) {
  const x = await openMeeting(s, id);
  if (!x) throw new Error("You're not invited to this meeting.");
  const { m, access } = x;
  if (m.status === "ended") throw new Error("This meeting has ended.");
  if (m.status === "cancelled") throw new Error("This meeting was cancelled.");
  if (!(await dailyReady())) throw new Error(NOT_SET_UP);
  const room = m.roomName && m.roomUrl ? { name: m.roomName, url: m.roomUrl } : await ensureRoom(`ryze-${m.id}`);
  if (!m.roomName) await db.meeting.update({ where: { id }, data: { roomName: room.name, roomUrl: room.url } });
  const token = await meetingToken({ room: room.name, userId: s.user.id, name: s.user.name, manager: access.manage, hours: 6 });
  return { id, title: m.title, url: room.url, token, record: m.record, manage: access.manage, startMuted: m.invites.length + 1 >= MUTE_AT,
    people: [m.host, ...m.invites.map((i) => i.user)].map((u) => ({ id: u.id, name: u.name })) };
}
export type JoinInfo = Awaited<ReturnType<typeof joinMeeting>>;

/** They're in the room: mark attendance, mark it live and make sure it's recording. */
export async function arrived(s: MeetingSession, id: string) {
  const x = await openMeeting(s, id);
  if (!x || !x.m.roomName || !["scheduled", "live"].includes(x.m.status)) return { recording: false };
  const now = new Date();
  await db.meeting.updateMany({ where: { id, status: "scheduled" }, data: { status: "live", startedAt: now } });
  await db.meeting.updateMany({ where: { id, status: "live" }, data: { emptySince: null } });
  await db.meetingInvite.updateMany({ where: { meetingId: id, userId: s.user.id, joinedAt: null }, data: { joinedAt: now } });
  if (!x.m.record) return { recording: false };
  const r = await startCapture(x.m.roomName);
  if (!r.ok) console.error("meeting capture", id, r.errors);
  return { recording: r.ok };
}

/** Rings people who aren't in yet. */
export async function ringPeople(s: MeetingSession, id: string, userIds: string[]) {
  const x = await openMeeting(s, id);
  if (!x || x.m.status !== "live") throw new Error("The meeting isn't running.");
  const on = [x.m.hostId, ...x.m.invites.map((i) => i.userId)].filter((u) => userIds.includes(u));
  await tell(on, `📹 ${s.user.name} is waiting for you`, `${x.m.title} is on now. Tap to join.`, id, s.user.id);
}

/** Over for everyone. The recording and transcript take a few minutes; the 2-minute sweep picks them up. */
export async function finishMeeting(id: string, by: string | null) {
  const m = await db.meeting.findUnique({ where: { id }, select: { record: true, roomName: true } });
  const now = new Date();
  const done = await db.meeting.updateMany({ where: { id, status: "live" }, data: { status: "ended", endedAt: now, recapStatus: m?.record ? "waiting" : "skipped", recordingsDone: !m?.record } });
  if (!done.count) return;
  if (m?.roomName) await closeRoom(m.roomName).catch((e) => console.error("close room", e));
  await audit(by, "meeting", id, "end");
}
export async function endForEveryone(s: MeetingSession, id: string) {
  await mustManage(s, id);
  await finishMeeting(id, s.user.id);
}

// ───────────── Every 2 minutes ─────────────

/** "Starts in 10 minutes" alerts, once each. */
export async function sweepStartingSoon(now = new Date()) {
  const soon = await db.meeting.findMany({ where: { status: "scheduled", remindedAt: null, startAt: { gt: new Date(now.getTime() - 5 * 60_000), lte: new Date(now.getTime() + 10 * 60_000) } }, include: { invites: true }, take: 50 });
  let sent = 0;
  for (const m of soon) {
    if (!(await db.meeting.updateMany({ where: { id: m.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
    const mins = Math.round((m.startAt.getTime() - now.getTime()) / 60_000);
    await notify([m.hostId, ...m.invites.map((i) => i.userId)], "meeting", { title: `📹 ${mins > 0 ? `In ${mins} min` : "Starting now"}: ${m.title}`.slice(0, 120), body: "Tap to join the video meeting.", url: meetingUrl(m.id), tag: `meeting-${m.id}` }, { alert: "meeting" })
      .catch((e) => console.error("meeting reminder", e));
    sent++;
  }
  return sent;
}

/** Ends meetings everyone walked out of. */
export async function sweepEmptyRooms(now = new Date()) {
  if (!(await dailyReady())) return 0;
  const live = await db.meeting.findMany({ where: { status: "live" }, select: { id: true, roomName: true, startAt: true, emptySince: true }, take: 50 });
  let ended = 0;
  await Promise.all(live.map(async (m) => {
    try {
      const n = m.roomName ? await peopleIn(m.roomName) : 0;
      if (n > 0) { if (m.emptySince) await db.meeting.update({ where: { id: m.id }, data: { emptySince: null } }); return; }
      if (!m.emptySince) { await db.meeting.update({ where: { id: m.id }, data: { emptySince: now } }); return; }
      if (emptyLongEnough(m, now)) { await finishMeeting(m.id, null); ended++; }
    } catch (e) { console.error("meeting presence", m.id, e); }
  }));
  return ended;
}
