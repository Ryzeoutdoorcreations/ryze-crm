import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { appointmentScope, ownOpportunity } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { addDays, dayMap, NO_REP, ymd } from "@/lib/day-map";
import { DayMapPanel } from "@/components/day-map-panel";
import { BookForm } from "@/components/book-form";

/** Full-page map of a day's appointments, optionally for booking a specific lead (?lead=). */
export default async function AppointmentMapPage({ searchParams }: { searchParams: Promise<{ day?: string; lead?: string; rep?: string }> }) {
  const session = await requireAccess("scheduling");
  const { perms } = session;
  const sp = await searchParams;
  // Booking and assigning from the map is for the office; Sales Reps use their own calendar's Map view (David 2026-12-05).
  if (session.user.role.ownRecordsOnly) redirect(`/schedule?view=map${/^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? `&day=${sp.day}` : ""}`);
  if (sp.lead) await ownOpportunity(session, sp.lead);
  const today = ymd(new Date());
  const data = await dayMap({ scope: appointmentScope(session), day: sp.day ?? (sp.lead ? addDays(today, 1) : today), rep: sp.rep, leadId: sp.lead });
  const day = data.day;
  const q = (o: Record<string, string | undefined>) => `/calendar/map?${new URLSearchParams(Object.entries({ day, lead: sp.lead, rep: sp.rep, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1 border text-sm ${on ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`;
  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Sales Appointment map</h1>
        <div className="flex flex-wrap gap-2 text-sm items-center">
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
      {sp.lead && can(perms, "scheduling", "create") && (
        <div className="bg-white rounded-xl border border-slate-300 p-4">
          <BookForm opportunityId={sp.lead} reps={data.reps} back={q({})} defaultDate={day} />
        </div>
      )}
      <div className="flex flex-wrap gap-2 items-center">
        <Link href={q({ rep: undefined })} className={chip(!sp.rep)}>Everyone</Link>
        <Link href={q({ rep: "none" })} className={chip(sp.rep === "none")}><span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: NO_REP }} />No rep yet</Link>
        {data.reps.map((r) => <Link key={r.id} href={q({ rep: r.id })} className={chip(sp.rep === r.id)}><span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5" style={{ background: r.color }} />{r.name}</Link>)}
      </div>
      <DayMapPanel data={data} dayHref={`${q({ day: undefined })}&day=`} />
      <p className="text-xs text-slate-500">Distances are straight-line miles; driving is usually a bit more. Pins with a dashed border are placed at the city centre because the street address couldn&apos;t be matched.</p>
    </div>
  );
}
