/** Production visits: booking crew time on a job, and moving it on the calendar. Arizona is always UTC-7. */
import { db } from "./db";
import { audit } from "./audit";
import { addDays, azMidnight, ymd } from "./day-map";

const DAY = 86_400_000;
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-07:00`);

export async function scheduleVisit(p: { jobId: string; day: string; time: string; days: number; endTime: string; crewIds: string[]; instructions?: string; title?: string }, userId: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) throw new Error("Pick the day.");
  const days = Math.max(1, Math.min(30, Math.round(p.days) || 1));
  const startAt = at(p.day, p.time || "07:00"), endAt = at(addDays(p.day, days - 1), p.endTime || "15:00");
  if (endAt <= startAt) throw new Error("The finish time is before the start.");
  const job = await db.job.findUniqueOrThrow({ where: { id: p.jobId }, select: { id: true, number: true, customerId: true, title: true, startAt: true, endAt: true } });
  const visit = await db.visit.create({ data: { jobId: job.id, title: p.title?.trim() || job.title || `Job #${job.number}`, status: "upcoming", startAt, endAt,
    instructions: p.instructions?.trim() || null, assignments: { create: [...new Set(p.crewIds)].map((crewMemberId) => ({ crewMemberId })) } } });
  // Keep the job's own dates covering its visits.
  await db.job.update({ where: { id: job.id }, data: {
    startAt: !job.startAt || startAt < job.startAt ? startAt : job.startAt, endAt: !job.endAt || endAt > job.endAt ? endAt : job.endAt } });
  await db.activity.create({ data: { type: "visit_scheduled", jobId: job.id, customerId: job.customerId, userId,
    body: `Visit booked ${startAt.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${days > 1 ? ` for ${days} days` : ""}` } });
  await audit(userId, "visit", visit.id, "create", { jobId: job.id, crew: p.crewIds });
  return visit;
}

/** Moves a visit (and all its days) so it starts on `toDay`, keeping its times and length. */
export async function moveVisit(visitId: string, toDay: string, userId: string) {
  const v = await db.visit.findUniqueOrThrow({ where: { id: visitId }, include: { job: { select: { id: true, customerId: true, number: true } } } });
  if (!v.startAt) throw new Error("This visit isn't scheduled yet.");
  if (v.completedAt) throw new Error("This visit is already complete.");
  const shift = azMidnight(toDay).getTime() - azMidnight(ymd(v.startAt)).getTime();
  if (!shift) return v;
  const startAt = new Date(v.startAt.getTime() + shift), endAt = v.endAt ? new Date(v.endAt.getTime() + shift) : null;
  const updated = await db.visit.update({ where: { id: v.id }, data: { startAt, endAt, status: "upcoming" } });
  if (v.job) {
    await db.activity.create({ data: { type: "visit_moved", jobId: v.job.id, customerId: v.job.customerId, userId,
      body: `Visit moved from ${ymdLabel(ymd(v.startAt))} to ${ymdLabel(toDay)}` } });
  }
  await audit(userId, "visit", v.id, "move", { from: v.startAt, to: startAt, days: Math.round(shift / DAY) });
  return updated;
}

/** Changes the day and times of a service call's visit. Crew and work order stay; a visit over several days keeps its length. */
export async function editServiceVisit(visitId: string, p: { day: string; time: string; endTime: string }, userId: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.day)) throw new Error("Pick the day.");
  if (!/^\d{2}:\d{2}$/.test(p.time) || !/^\d{2}:\d{2}$/.test(p.endTime)) throw new Error("Pick both times.");
  const v = await db.visit.findUniqueOrThrow({ where: { id: visitId }, include: { job: { select: { id: true, customerId: true } } } });
  if (!v.startAt) throw new Error("This visit isn't scheduled yet.");
  if (v.completedAt) throw new Error("This visit is already done. Tap Reopen first to change it.");
  const extraDays = visitDays(v.startAt, v.endAt).length - 1;
  const startAt = at(p.day, p.time), endAt = at(addDays(p.day, extraDays), p.endTime);
  if (endAt <= startAt) throw new Error("The done by time has to be after the arrive time.");
  if (!v.allDay && +startAt === +v.startAt && +endAt === +(v.endAt ?? 0)) return { visit: v, changed: false };
  const visit = await db.visit.update({ where: { id: v.id }, data: { startAt, endAt, allDay: false, status: "upcoming" } });
  if (v.job) {
    // A service call's job has no dates of its own, so it follows its visits.
    const span = await db.visit.aggregate({ where: { jobId: v.job.id }, _min: { startAt: true }, _max: { endAt: true } });
    await db.job.update({ where: { id: v.job.id }, data: { startAt: span._min.startAt, endAt: span._max.endAt } });
    await db.activity.create({ data: { type: "visit_moved", jobId: v.job.id, customerId: v.job.customerId, userId,
      body: `Visit changed from ${spanLabel(v.startAt, v.endAt, v.allDay)} to ${spanLabel(startAt, endAt)}` } });
  }
  await audit(userId, "visit", v.id, "reschedule", { from: [v.startAt, v.endAt], to: [startAt, endAt] });
  return { visit, changed: true };
}

/** Sets who's on a visit (the field crew boxes ticked). Works on any visit, already scheduled or not. */
export async function setVisitCrew(visitId: string, crewIds: string[], userId: string) {
  const v = await db.visit.findUniqueOrThrow({ where: { id: visitId }, include: { assignments: { include: { crewMember: { select: { id: true, name: true } } } }, job: { select: { id: true, customerId: true } } } });
  const want = [...new Set(crewIds.filter(Boolean))];
  const had = v.assignments.map((a) => a.crewMemberId);
  const add = want.filter((id) => !had.includes(id)), drop = had.filter((id) => !want.includes(id));
  if (!add.length && !drop.length) return v;
  await db.$transaction([
    db.visitAssignment.deleteMany({ where: { visitId, crewMemberId: { in: drop } } }),
    db.visitAssignment.createMany({ data: add.map((crewMemberId) => ({ visitId, crewMemberId })), skipDuplicates: true }),
  ]);
  const names = want.length ? (await db.crewMember.findMany({ where: { id: { in: want } }, select: { name: true }, orderBy: { name: "asc" } })).map((c) => c.name).join(", ") : "";
  if (v.job) {
    await db.activity.create({ data: { type: "visit_crew", jobId: v.job.id, customerId: v.job.customerId, userId,
      body: `${v.startAt ? `Visit ${ymdLabel(ymd(v.startAt))}` : "Visit"} crew ${names ? `set to ${names}` : "cleared"}` } });
  }
  await audit(userId, "visit", v.id, "crew", { from: had, to: want });
  return v;
}

/** Calendar drag from one crew column to another: swap that crew for the new one, keep anyone else on the visit. */
export async function swapVisitCrew(visitId: string, fromCrew: string, toCrew: string, fieldCrewIds: string[], userId: string) {
  const v = await db.visit.findUniqueOrThrow({ where: { id: visitId }, select: { completedAt: true, assignments: { select: { crewMemberId: true } } } });
  if (v.completedAt) throw new Error("This visit is already complete.");
  const had = v.assignments.map((a) => a.crewMemberId);
  // "none" = the No field crew column. Dropping there takes every field crew off; non-field people (e.g. a PM) stay.
  let next = toCrew === "none" ? had.filter((id) => !fieldCrewIds.includes(id)) : had.filter((id) => id !== fromCrew);
  if (toCrew !== "none") next = [...next, toCrew];
  return setVisitCrew(visitId, next, userId);
}

export async function completeVisit(visitId: string, done: boolean, userId: string) {
  const v = await db.visit.update({ where: { id: visitId }, data: done ? { completedAt: new Date(), status: "completed" } : { completedAt: null, status: "upcoming" } });
  await audit(userId, "visit", v.id, done ? "complete" : "reopen");
  return v;
}

const ymdLabel = (d: string) => azMidnight(d).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });

const hm = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
/** "Tue, Dec 29, 8:00 AM – 10:00 AM" */
export function spanLabel(startAt: Date, endAt: Date | null, allDay = false) {
  const first = ymd(startAt), last = endAt && endAt > startAt ? ymd(new Date(endAt.getTime() - 1)) : first;
  if (allDay) return ymdLabel(first);
  return `${ymdLabel(first)}, ${hm(startAt)}${endAt ? ` – ${last !== first ? `${ymdLabel(last)}, ` : ""}${hm(endAt)}` : ""}`;
}

/** The Arizona days a visit covers (multi-day visits show on each day). Capped so a bad record can't flood the calendar. */
export function visitDays(startAt: Date, endAt: Date | null) {
  const first = ymd(startAt), last = endAt && endAt > startAt ? ymd(new Date(endAt.getTime() - 1)) : first;
  const out: string[] = [];
  for (let d = first; d <= last && out.length < 31; d = addDays(d, 1)) out.push(d);
  return out;
}
