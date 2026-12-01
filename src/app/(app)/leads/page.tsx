import { after } from "next/server";
import { runAutomationsIfDue } from "@/lib/automations";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { listReps } from "@/lib/reps";
import { CONTACT_OUTCOMES } from "@/lib/leads";
import { regionOf } from "@/lib/geo";
import { BookForm } from "@/components/book-form";
import { AddressFields } from "@/components/address-fields";
import { placesReady } from "@/lib/places";
import { BookNowFields } from "@/components/book-now-fields";
import { LeadSourceFields } from "@/components/lead-source-fields";
import { addDay, eventTeam, todayAz } from "@/lib/events";
import { addLead, logContactAction, lostAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
/** Speed to lead: a new lead untouched this long is flagged. */
const FLAG_MINUTES = 15;

function age(d: Date) {
  const m = Math.floor((Date.now() - d.getTime()) / 60_000);
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ added?: string; name?: string; error?: string; source?: string; booked?: string; add?: string; apptDate?: string; apptTime?: string }> }) {
  const { perms } = await requireAccess("leads");
  after(runAutomationsIfDue);
  const sp = await searchParams;
  const today = todayAz();
  const [leads, sources, reps, events, team] = await Promise.all([
    db.opportunity.findMany({
      where: { stage: { key: { in: ["new_lead", "contact_attempted"] } }, customer: { isTest: false }, ...(sp.source ? { leadSourceId: sp.source } : {}) },
      orderBy: { createdAt: "desc" }, take: 200,
      include: { stage: true, leadSource: true, setter: { select: { name: true } }, customer: { select: { displayName: true, phone: true, email: true, billingCity: true } },
        activities: { where: { type: "contact_attempt" }, orderBy: { occurredAt: "desc" }, select: { body: true, occurredAt: true } } } }),
    db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" } }),
    listReps(),
    db.event.findMany({ where: { status: { not: "cancelled" }, endDay: { gte: addDay(today, -14) }, startDay: { lte: addDay(today, 7) } }, orderBy: [{ startDay: "desc" }], select: { id: true, name: true } }),
    eventTeam({ activeOnly: true }),
  ]);
  const edit = can(perms, "leads", "edit");
  const book = can(perms, "scheduling", "create");
  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap gap-3 items-baseline justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Book New Lead <span className="text-slate-400 font-normal text-lg">{leads.length}</span></h1>
        <div className="flex gap-3 text-sm">
          <Link href="/leads/event" className="text-violet-700 hover:underline">Event sign-up mode</Link>
          <Link href="/calendar" className="text-violet-700 hover:underline">Calendar</Link>
        </div>
      </div>
      {sp.added && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">
        {sp.added === "existing" ? `${sp.name} is already in the CRM with an open deal, so the inquiry was added to their history.` : `${sp.name} added as a new lead.`}{sp.booked ? ` Appointment booked for ${sp.booked}.` : ""}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {can(perms, "leads", "create") && (
        <details id="add-lead" className="bg-white rounded-xl border border-slate-200 p-4" open={!leads.length || sp.add === "1"}>
          <summary className="cursor-pointer font-semibold text-slate-900">+ Add a lead</summary>
          <form action={addLead} className="mt-3 grid gap-2 sm:grid-cols-3">
            <input name="firstName" placeholder="First name" className={input} />
            <input name="lastName" placeholder="Last name" className={input} />
            <input name="phone" placeholder="Phone" inputMode="tel" className={input} />
            <input name="email" placeholder="Email" type="email" className={input} />
            <AddressFields lookup={placesReady()} />
            <LeadSourceFields sources={sources.map((s) => ({ id: s.id, name: s.name }))} events={events}
              ambassadors={team.map((t) => ({ id: t.userId, name: t.user.name }))} className={input} />
            <input name="notes" placeholder="What are they interested in?" className={input} />
            {book && <BookNowFields reps={reps} date={sp.apptDate} time={sp.apptTime} />}
            <button className="sm:col-span-3 justify-self-start rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add lead</button>
          </form>
        </details>
      )}

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/leads" className={`rounded-full px-3 py-1 border ${!sp.source ? "bg-slate-900 text-white border-slate-900" : "border-slate-300"}`}>All sources</Link>
        {sources.map((s) => <Link key={s.id} href={`/leads?source=${s.id}`} className={`rounded-full px-3 py-1 border ${sp.source === s.id ? "bg-slate-900 text-white border-slate-900" : "border-slate-300"}`}>{s.name}</Link>)}
      </div>

      <ul className="space-y-3">
        {leads.map((o) => {
          const fresh = o.stage.key === "new_lead";
          const late = fresh && Date.now() - o.createdAt.getTime() > FLAG_MINUTES * 60_000;
          return (
            <li key={o.id} className={`bg-white rounded-xl border p-4 space-y-3 ${late ? "border-red-300" : "border-slate-200"}`}>
              <div className="flex flex-wrap gap-x-4 gap-y-1 items-baseline">
                <Link href={`/customers/${o.customerId}`} className="font-semibold text-slate-900 hover:text-violet-700">{o.customer.displayName}</Link>
                {o.customer.phone && <a href={`tel:${o.customer.phone}`} className="text-violet-700">{phone(o.customer.phone)}</a>}
                {o.customer.phone && <Link href={`/texts/${o.customerId}`} className="rounded-full bg-violet-50 px-2.5 py-0.5 text-sm text-violet-700">💬 Text</Link>}
                {o.customer.email && <a href={`mailto:${o.customer.email}`} className="text-slate-600 text-sm">{o.customer.email}</a>}
                <span className="text-sm text-slate-500">{[o.customer.billingCity && `${o.customer.billingCity} (${regionOf(o.customer.billingCity)})`, o.leadSource?.name, o.campaign].filter(Boolean).join(" · ")}</span>
                <span className={`ml-auto text-xs rounded px-2 py-0.5 ${fresh ? (late ? "bg-red-100 text-red-800" : "bg-sky-100 text-sky-800") : "bg-slate-100 text-slate-700"}`}>
                  {fresh ? `New · ${age(o.createdAt)} old${late ? ", not contacted yet" : ""}` : `${o.activities.length} attempt${o.activities.length === 1 ? "" : "s"} · last ${age(o.activities[0]?.occurredAt ?? o.stageEnteredAt)} ago`}</span>
              </div>
              {o.activities[0] && <p className="text-xs text-slate-500">Last: {o.activities[0].body}{o.setter ? ` (${o.setter.name})` : ""}</p>}
              {edit && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(CONTACT_OUTCOMES).map(([k, label]) => (
                    <form key={k} action={logContactAction}><input type="hidden" name="opportunityId" value={o.id} /><input type="hidden" name="outcome" value={k} />
                      <button className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">{label}</button></form>
                  ))}
                  <details className="text-xs"><summary className="cursor-pointer rounded-md border border-slate-300 px-2.5 py-1 text-red-700 list-none">Not interested</summary>
                    <form action={lostAction} className="mt-2 flex gap-2"><input type="hidden" name="opportunityId" value={o.id} />
                      <input name="reason" placeholder="Reason" className={input} /><button className="rounded-md border border-red-300 px-2 text-red-700">Close as lost</button></form>
                  </details>
                </div>
              )}
              {book && (
                <details><summary className="cursor-pointer text-sm font-medium text-teal-800">Book appointment</summary>
                  <div className="mt-2 space-y-2">
                    <BookForm opportunityId={o.id} reps={reps} defaultRepId={o.ownerId} back="/leads" showMap /></div></details>
              )}
            </li>
          );
        })}
        {!leads.length && <li className="text-center text-slate-500 py-10">No open leads. New leads from forms, events and ads show up here.</li>}
      </ul>
    </div>
  );
}
