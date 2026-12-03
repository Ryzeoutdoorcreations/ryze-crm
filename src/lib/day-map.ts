/**
 * Everything the appointment map shows for one day: pins coloured by rep, a list with region and distance
 * from the lead being booked, and the days in the next two weeks when a rep is already near that lead.
 * Used by the map page and by the live map inside booking forms.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { listReps } from "./reps";
import { locate, miles, regionOf, spotFor, type Addr } from "./geo";

const TZ = "America/Phoenix";
export const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
export const azMidnight = (day: string) => new Date(`${day}T00:00:00-07:00`);
export const addDays = (day: string, n: number) => ymd(new Date(azMidnight(day).getTime() + n * 86_400_000 + 12 * 3_600_000));
export const dayLabel = (d: string) => azMidnight(d).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export const COLORS = ["#7c3aed", "#0d9488", "#2563eb", "#db2777", "#ea580c", "#16a34a", "#b45309", "#0891b2", "#9333ea", "#dc2626"];
export const NO_REP = "#64748b";
/** Same colour for a rep everywhere (map, calendar), by their place in the rep list. */
export const colorForRep = (reps: { id: string }[], id: string | null | undefined) => (id ? COLORS[Math.max(0, reps.findIndex((r) => r.id === id)) % COLORS.length] : NO_REP);
export const NEAR_MILES = 15;
const HORIZON = 14;

type Loc = { street1: string | null; city: string | null; state: string | null; zip: string | null } | null;
type Cust = { billingStreet1: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null };
const addrOf = (prop: Loc, c: Cust): Addr => (prop?.street1 || prop?.city ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip }
  : { street: c.billingStreet1, city: c.billingCity, state: c.billingState, zip: c.billingZip });
const addrSel = { select: { street1: true, city: true, state: true, zip: true } } as const;
const custSel = { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true } } as const;
const apptInclude = { assignedTo: { select: { id: true, name: true } }, customer: custSel, opportunity: { select: { property: addrSel } } } as const;

export type MapPoint = { id: string; lat: number; lng: number; color: string; label: string; title: string; approx?: boolean; focus?: boolean };
export type DayMap = {
  day: string; dayLabel: string;
  points: MapPoint[];
  rows: { id: string; n: number; time: string; customerId: string; customer: string; address: string; region: string | null; rep: string | null; color: string; dist: number | null; onMap: boolean; approx: boolean }[];
  suggestions: { day: string; label: string; count: number; closest: number; closestTime: string; closestRep: string | null }[];
  regionCounts: [string, number][];
  reps: { id: string; name: string; color: string }[];
  lead: { name: string; address: string; region: string | null; located: boolean } | null;
};

export async function dayMap(p: { day: string; rep?: string | null; leadId?: string | null; addr?: Addr | null; leadName?: string | null; scope?: Prisma.AppointmentWhereInput }): Promise<DayMap> {
  // Practice appointments from training (test customers) never show on the map.
  const scope: Prisma.AppointmentWhereInput = { AND: [p.scope ?? {}, { customer: { isTest: false } }] };
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(p.day) ? p.day : today;
  const lead = p.leadId ? await db.opportunity.findUnique({ where: { id: p.leadId }, include: { property: addrSel, customer: custSel } }) : null;
  const leadAddr: Addr | null = lead ? addrOf(lead.property, lead.customer) : p.addr?.street || p.addr?.city ? p.addr! : null;
  const ahead = !!leadAddr;
  const inWindow = ahead && day >= today && day < addDays(today, HORIZON);
  const [window, reps] = await Promise.all([
    ahead ? db.appointment.findMany({ where: { ...scope, status: { in: ["scheduled", "confirmed"] }, startAt: { gte: azMidnight(today), lt: azMidnight(addDays(today, HORIZON)) } },
      orderBy: { startAt: "asc" }, take: 500, include: apptInclude }) : Promise.resolve([]),
    listReps(),
  ]);
  const dayAll = inWindow ? window.filter((a) => ymd(a.startAt) === day)
    : await db.appointment.findMany({ where: { ...scope, status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { gte: azMidnight(day), lt: azMidnight(addDays(day, 1)) } },
        orderBy: { startAt: "asc" }, include: apptInclude });
  const shown = p.rep ? dayAll.filter((a) => (p.rep === "none" ? !a.assignedToId : a.assignedToId === p.rep)) : dayAll;
  const apptAddr = (a: (typeof dayAll)[number]) => addrOf(a.opportunity?.property ?? null, a.customer);
  const spots = await locate([...(leadAddr ? [leadAddr] : []), ...shown.map(apptAddr), ...window.map(apptAddr)], 15);
  const leadSpot = leadAddr ? spotFor(spots, leadAddr) : null;
  const repColor = (id: string | null | undefined) => colorForRep(reps, id);

  const rows: DayMap["rows"] = shown.map((a, i) => {
    const ad = apptAddr(a), s = spotFor(spots, ad);
    return { id: a.id, n: i + 1, time: `${time(a.startAt)}–${time(a.endAt)}`, customerId: a.customer.id, customer: a.customer.displayName,
      address: [ad.street, ad.city].filter(Boolean).join(", "), region: regionOf(ad.city), rep: a.assignedTo?.name ?? null, color: repColor(a.assignedToId),
      dist: s && leadSpot ? Math.round(miles(s, leadSpot) * 10) / 10 : null, onMap: !!s, approx: !!s?.approx };
  });
  const points: MapPoint[] = shown.flatMap((a, i) => {
    const s = spotFor(spots, apptAddr(a));
    return s ? [{ id: a.id, lat: s.lat, lng: s.lng, color: repColor(a.assignedToId), label: String(i + 1), approx: s.approx,
      title: `${i + 1}. ${time(a.startAt)} ${a.customer.displayName} · ${a.assignedTo?.name ?? "no rep yet"}` }] : [];
  });
  const leadName = lead?.customer.displayName ?? p.leadName ?? "New lead";
  if (leadSpot) points.push({ id: "lead", lat: leadSpot.lat, lng: leadSpot.lng, color: "#111827", label: "★", focus: true, approx: leadSpot.approx, title: `${leadName} (booking now)` });

  const suggestions: DayMap["suggestions"] = leadSpot ? Array.from({ length: HORIZON }, (_, i) => addDays(today, i)).flatMap((d) => {
    const near = window.filter((a) => ymd(a.startAt) === d).flatMap((a) => { const s = spotFor(spots, apptAddr(a)); return s ? [{ a, d: miles(s, leadSpot) }] : []; })
      .filter((x) => x.d <= NEAR_MILES).sort((x, y) => x.d - y.d);
    return near.length ? [{ day: d, label: dayLabel(d), count: near.length, closest: Math.round(near[0].d * 10) / 10, closestTime: time(near[0].a.startAt), closestRep: near[0].a.assignedTo?.name ?? null }] : [];
  }) : [];

  const counts = new Map<string, number>();
  for (const a of dayAll) { const r = regionOf(apptAddr(a).city) ?? "No address"; counts.set(r, (counts.get(r) ?? 0) + 1); }
  return {
    day, dayLabel: dayLabel(day), points, rows: leadSpot ? [...rows].sort((x, y) => (x.dist ?? 1e9) - (y.dist ?? 1e9)) : rows, suggestions,
    regionCounts: [...counts.entries()], reps: reps.map((r) => ({ ...r, color: repColor(r.id) })),
    lead: leadAddr || lead ? { name: leadName, address: [leadAddr?.street, leadAddr?.city].filter(Boolean).join(", "), region: regionOf(leadAddr?.city), located: !!leadSpot } : null,
  };
}
