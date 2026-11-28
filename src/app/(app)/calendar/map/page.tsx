import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { listReps } from "@/lib/reps";
import { locate, miles, regionOf, spotFor, type Addr } from "@/lib/geo";
import { AppointmentMap, type MapPoint } from "@/components/appointment-map";
import { BookForm } from "@/components/book-form";

const TZ = "America/Phoenix";
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const azMidnight = (day: string) => new Date(`${day}T00:00:00-07:00`);
const addDays = (day: string, n: number) => ymd(new Date(azMidnight(day).getTime() + n * 86_400_000 + 12 * 3_600_000));
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** Distinct colours for reps; grey is "no rep yet". */
const COLORS = ["#7c3aed", "#0d9488", "#2563eb", "#db2777", "#ea580c", "#16a34a", "#b45309", "#0891b2", "#9333ea", "#dc2626"];
const NO_REP = "#64748b";
/** "Nearby" for suggesting days: within this many miles of the lead. */
const NEAR = 15;

type Loc = { street1: string | null; city: string | null; state: string | null; zip: string | null } | null;
const addrOf = (prop: Loc, c: { billingStreet1: string | null; billingCity: string | null; billingState: string | null; billingZip: string | null }): Addr =>
  prop?.street1 || prop?.city ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip }
    : { street: c.billingStreet1, city: c.billingCity, state: c.billingState, zip: c.billingZip };
const addrSel = { select: { street1: true, city: true, state: true, zip: true } } as const;
const custSel = { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true } } as const;

export default async function AppointmentMapPage({ searchParams }: { searchParams: Promise<{ day?: string; lead?: string; rep?: string }> }) {
  const { perms } = await requireAccess("scheduling");
  const sp = await searchParams;
  const today = ymd(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : sp.lead ? addDays(today, 1) : today;
  const lead = sp.lead ? await db.opportunity.findUnique({ where: { id: sp.lead }, include: { property: addrSel, customer: custSel } }) : null;
  // With a lead, look two weeks ahead so we can suggest days when a rep is already nearby.
  const horizon = lead ? 14 : 1;
  const start = lead ? today : day;
  const [appts, reps] = await Promise.all([
    db.appointment.findMany({ where: { status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { gte: azMidnight(start), lt: azMidnight(addDays(start, horizon)) } },
      orderBy: { startAt: "asc" }, take: 400,
      include: { assignedTo: { select: { id: true, name: true } }, customer: custSel, opportunity: { select: { property: addrSel } } } }),
    listReps(),
  ]);
  // Also make sure the chosen day is loaded when it is outside the two-week window.
  const dayAppts = day >= start && day < addDays(start, horizon) ? appts.filter((a) => ymd(a.startAt) === day)
    : await db.appointment.findMany({ where: { status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { gte: azMidnight(day), lt: azMidnight(addDays(day, 1)) } },
        orderBy: { startAt: "asc" }, include: { assignedTo: { select: { id: true, name: true } }, customer: custSel, opportunity: { select: { property: addrSel } } } });
  const shown = sp.rep ? dayAppts.filter((a) => (sp.rep === "none" ? !a.assignedToId : a.assignedToId === sp.rep)) : dayAppts;

  const leadAddr = lead ? addrOf(lead.property, lead.customer) : null;
  const allAppts = [...new Map([...appts, ...dayAppts].map((a) => [a.id, a])).values()];
  const apptAddr = (a: (typeof allAppts)[number]) => addrOf(a.opportunity?.property ?? null, a.customer);
  // Look up the day's addresses first so its pins are exact; the two-week list can use city centres.
  const spots = await locate([...(leadAddr ? [leadAddr] : []), ...shown.map(apptAddr), ...allAppts.map(apptAddr)], 15);
  const leadSpot = leadAddr ? spotFor(spots, leadAddr) : null;
  const repColor = (id: string | null | undefined) => (id ? COLORS[Math.max(0, reps.findIndex((r) => r.id === id)) % COLORS.length] : NO_REP);

  const rows = shown.map((a, i) => {
    const s = spotFor(spots, apptAddr(a));
    return { a, n: i + 1, spot: s, region: regionOf(apptAddr(a).city), dist: s && leadSpot ? miles(s, leadSpot) : null };
  });
  const points: MapPoint[] = rows.filter((r) => r.spot).map((r) => ({ id: r.a.id, lat: r.spot!.lat, lng: r.spot!.lng, color: repColor(r.a.assignedToId), label: String(r.n),
    approx: r.spot!.approx, title: `${r.n}. ${time(r.a.startAt)} ${r.a.customer.displayName} · ${r.a.assignedTo?.name ?? "no rep yet"}` }));
  if (lead && leadSpot) points.push({ id: "lead", lat: leadSpot.lat, lng: leadSpot.lng, color: "#111827", label: "★", focus: true, approx: leadSpot.approx, title: `${lead.customer.displayName} (booking now)` });

  // Days in the next two weeks with appointments near the lead.
  const suggestions = lead && leadSpot ? Array.from({ length: horizon }, (_, i) => addDays(today, i)).map((d) => {
    const near = appts.filter((a) => ymd(a.startAt) === d).map((a) => ({ a, s: spotFor(spots, apptAddr(a)) }))
      .filter((x) => x.s && miles(x.s, leadSpot) <= NEAR).map((x) => ({ ...x, d: miles(x.s!, leadSpot) })).sort((x, y) => x.d - y.d);
    return { d, near };
  }).filter((x) => x.near.length) : [];

  const regionCounts = Object.entries(dayAppts.reduce<Record<string, number>>((m, a) => { const r = regionOf(apptAddr(a).city) ?? "No address"; m[r] = (m[r] ?? 0) + 1; return m; }, {}));
  const q = (o: Record<string, string | undefined>) => `/calendar/map?${new URLSearchParams(Object.entries({ day, lead: sp.lead, rep: sp.rep, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  const dayLabel = (d: string) => azMidnight(d).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
  const book = can(perms, "scheduling", "create");

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Appointment map <span className="text-slate-400 font-normal text-lg">{dayLabel(day)}</span></h1>
        <div className="flex gap-2 text-sm items-center">
          <Link href={q({ day: addDays(day, -1) })} className="rounded-md border border-slate-300 bg-white px-3 py-1">← Day</Link>
          <Link href={q({ day: today })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Today</Link>
          <Link href={q({ day: addDays(day, 1) })} className="rounded-md border border-slate-300 bg-white px-3 py-1">Day →</Link>
          <form action="/calendar/map" className="flex gap-1">
            {sp.lead && <input type="hidden" name="lead" value={sp.lead} />}{sp.rep && <input type="hidden" name="rep" value={sp.rep} />}
            <input type="date" name="day" defaultValue={day} className="rounded-md border border-slate-300 px-2 py-1" /><button className="rounded-md border border-slate-300 bg-white px-2">Go</button>
          </form>
          <Link href={`/calendar?day=${day}&days=1`} className="text-violet-700 hover:underline">List view</Link>
        </div>
      </div>

      {lead && (
        <div className="bg-white rounded-xl border border-slate-300 p-4 space-y-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1 items-baseline">
            <span className="text-xs uppercase tracking-wide text-slate-500">Booking</span>
            <Link href={`/customers/${lead.customer.id}`} className="font-semibold text-slate-900">★ {lead.customer.displayName}</Link>
            {lead.customer.phone && <a href={`tel:${lead.customer.phone}`} className="text-violet-700 text-sm">{phone(lead.customer.phone)}</a>}
            <span className="text-sm text-slate-600">{[leadAddr?.street, leadAddr?.city].filter(Boolean).join(", ") || "No address yet"}{leadAddr?.city ? ` · ${regionOf(leadAddr.city)}` : ""}</span>
          </div>
          {!leadSpot && <p className="text-sm text-amber-800">Add a street and city to this customer to see them on the map and get distances.</p>}
          {leadSpot && (
            <div className="text-sm">
              <p className="font-medium text-slate-800">Days with a rep already within {NEAR} miles</p>
              {suggestions.length ? (
                <div className="mt-1 flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <Link key={s.d} href={q({ day: s.d })} className={`rounded-lg border px-3 py-1.5 ${s.d === day ? "border-violet-600 bg-violet-50" : "border-slate-300 hover:bg-slate-50"}`}>
                      <b>{dayLabel(s.d)}</b>: {s.near.length} nearby, closest {s.near[0].d.toFixed(1)} mi ({time(s.near[0].a.startAt)}{s.near[0].a.assignedTo ? `, ${s.near[0].a.assignedTo.name}` : ""})
                    </Link>
                  ))}
                </div>
              ) : <p className="text-slate-500">Nothing booked near them in the next two weeks, so any day works.</p>}
            </div>
          )}
          {book && <BookForm opportunityId={lead.id} reps={reps} defaultRepId={lead.ownerId} back={q({})} defaultDate={day} />}
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <Link href={q({ rep: undefined })} className={chip(!sp.rep)}>Everyone</Link>
        <Link href={q({ rep: "none" })} className={chip(sp.rep === "none")}><span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: NO_REP }} />No rep yet</Link>
        {reps.map((r) => <Link key={r.id} href={q({ rep: r.id })} className={chip(sp.rep === r.id)}><span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: repColor(r.id) }} />{r.name}</Link>)}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <AppointmentMap points={points} />
        <div className="space-y-3">
          {regionCounts.length > 0 && <p className="text-sm text-slate-600">{regionCounts.map(([r, n]) => `${r}: ${n}`).join(" · ")}</p>}
          <ol className="space-y-2">
            {(leadSpot ? [...rows].sort((x, y) => (x.dist ?? 1e9) - (y.dist ?? 1e9)) : rows).map((r) => (
              <li key={r.a.id} className="bg-white rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="inline-flex w-6 h-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: repColor(r.a.assignedToId) }}>{r.n}</span>
                  <span className="font-mono">{time(r.a.startAt)}–{time(r.a.endAt)}</span>
                  {r.dist !== null && <span className="ml-auto font-medium text-slate-800">{r.dist.toFixed(1)} mi</span>}
                </div>
                <p className="mt-1 font-medium text-slate-900">{r.a.customer.displayName}</p>
                <p className="text-slate-600">{[apptAddr(r.a).street, apptAddr(r.a).city].filter(Boolean).join(", ") || "No address"}{r.region ? ` · ${r.region}` : ""}</p>
                <p className={r.a.assignedTo ? "text-slate-500" : "text-amber-700"}>{r.a.assignedTo?.name ?? "No rep yet"}{!r.spot ? " · not on the map (no address)" : r.spot.approx ? " · pin is approximate" : ""}</p>
              </li>
            ))}
            {!rows.length && <li className="text-slate-500 text-sm text-center py-8">Nothing booked this day{sp.rep ? " for this filter" : ""}.</li>}
          </ol>
        </div>
      </div>
      <p className="text-xs text-slate-500">Distances are straight-line miles; driving is usually a bit more. Pins with a dashed border are placed at the city centre because the street address couldn&apos;t be matched.</p>
    </div>
  );
}
