/**
 * Reports > On time (David 2026-12-16): did reps start their sales appointments on time? Uses the time the rep tapped
 * "Start appointment" (src/lib/appointment-start.ts) against the booked time. Sales appointments that already happened
 * (not cancelled / no-show), Arizona time, no test customers. Counting starts the first day anyone used Start, so
 * appointments from before the button existed don't show up as "not started".
 */
import { db } from "./db";
import type { ReportPeriod } from "./reports";
import { isOnTime, minutesLate, ON_TIME_GRACE_MIN, milesFromHouse, skippedStart, startFlag } from "./appointment-start";

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export type OnTimeRepRow = { id: string; name: string; appts: number; started: number; onTime: number; late: number; notStarted: number; avgLate: number | null; worst: number | null;
  /** Started by opening a drawing / quote / design instead of tapping Start (David 2026-12-20) */ skipped: number;
  /** Started more than a quarter mile from the house, or with location off */ flagged: number };

export async function onTimeReport(p: ReportPeriod, repId?: string) {
  const now = new Date();
  const first = await db.appointment.findFirst({ where: { startedAt: { not: null } }, orderBy: { startedAt: "asc" }, select: { startedAt: true } });
  if (!first?.startedAt) return null;
  const since = new Date(first.startedAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) + "T00:00:00-07:00");
  const gte = p.span.gte && p.span.gte > since ? p.span.gte : since;
  const lt = new Date(Math.min(p.span.lt.getTime(), now.getTime()));
  const appts = await db.appointment.findMany({
    where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { gte, lt }, assignedToId: repId ?? { not: null }, customer: { isTest: false } },
    orderBy: { startAt: "desc" },
    select: { id: true, startAt: true, startedAt: true, startedOffline: true, startedLat: true, startedLng: true, startedVia: true, customerId: true,
      customer: { select: { displayName: true } }, assignedTo: { select: { id: true, name: true } },
      opportunity: { select: { property: { select: { latitude: true, longitude: true } } } } },
  });

  const reps = new Map<string, OnTimeRepRow & { lateMins: number[] }>();
  for (const a of appts) {
    const r = a.assignedTo!;
    const row = reps.get(r.id) ?? { id: r.id, name: r.name, appts: 0, started: 0, onTime: 0, late: 0, notStarted: 0, avgLate: null, worst: null, skipped: 0, flagged: 0, lateMins: [] };
    row.appts++;
    if (!a.startedAt) row.notStarted++;
    else {
      row.started++;
      if (skippedStart(a.startedVia)) row.skipped++;
      if (startFlag(a, a.opportunity?.property)) row.flagged++;
      if (isOnTime(a.startAt, a.startedAt)) row.onTime++;
      else { row.late++; row.lateMins.push(minutesLate(a.startAt, a.startedAt)); }
    }
    reps.set(r.id, row);
  }
  const rows: OnTimeRepRow[] = [...reps.values()].map(({ lateMins, ...r }) => ({ ...r,
    avgLate: lateMins.length ? Math.round(lateMins.reduce((x, y) => x + y, 0) / lateMins.length) : null,
    worst: lateMins.length ? Math.max(...lateMins) : null,
  })).sort((a, b) => pct(b.onTime, b.started) - pct(a.onTime, a.started) || b.appts - a.appts);

  const started = appts.filter((a) => a.startedAt);
  const onTime = started.filter((a) => isOnTime(a.startAt, a.startedAt!)).length;
  const lateMins = started.map((a) => minutesLate(a.startAt, a.startedAt!)).filter((m) => m > ON_TIME_GRACE_MIN);
  return {
    since,
    total: { appts: appts.length, started: started.length, onTime, late: started.length - onTime, notStarted: appts.length - started.length,
      skipped: started.filter((a) => skippedStart(a.startedVia)).length, flagged: started.filter((a) => startFlag(a, a.opportunity?.property)).length,
      onTimeRate: pct(onTime, started.length), avgLate: lateMins.length ? Math.round(lateMins.reduce((x, y) => x + y, 0) / lateMins.length) : null },
    rows,
    list: appts.slice(0, 200).map((a) => ({ id: a.id, customerId: a.customerId, customer: a.customer.displayName, rep: a.assignedTo!.name, startAt: a.startAt, startedAt: a.startedAt,
      offline: a.startedOffline, lat: a.startedLat, lng: a.startedLng, miles: milesFromHouse(a, a.opportunity?.property), via: a.startedVia, flag: startFlag(a, a.opportunity?.property) })),
  };
}
