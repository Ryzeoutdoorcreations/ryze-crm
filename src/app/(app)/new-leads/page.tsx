import { after } from "next/server";
import Link from "next/link";
import { runAutomationsIfDue } from "@/lib/automations";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { listReps } from "@/lib/reps";
import { CONTACT_OUTCOMES } from "@/lib/leads";
import { regionOf } from "@/lib/geo";
import { BookForm } from "@/components/book-form";
import { logContactAction, lostAction } from "../leads/actions";

/**
 * New leads (David, 2026-12-02): every lead that comes in on its own (website and Google forms, Meta and Google LSA
 * through GoHighLevel, the events team, anyone added without an appointment) lands here until a setter books it or
 * closes it. Booking a lead by hand is a separate screen, Book New Lead (/leads).
 * A lead leaves this list once it has an appointment (Appointment Scheduled) or is closed as lost.
 */

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
/** Speed to lead: a new lead untouched this long is flagged. */
const FLAG_MINUTES = 15;

function age(d: Date) {
  const m = Math.floor((Date.now() - d.getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}
const ago = (d: Date) => { const a = age(d); return a === "just now" ? a : `${a} ago`; };

const SHOW = { all: "All", new: "Not contacted", tried: "Tried" } as const;
type Show = keyof typeof SHOW;

export default async function NewLeadsPage({ searchParams }: { searchParams: Promise<{ source?: string; show?: string; error?: string }> }) {
  const { perms } = await requireAccess("leads");
  after(runAutomationsIfDue);
  const sp = await searchParams;
  const show: Show = sp.show === "new" || sp.show === "tried" ? sp.show : "all";
  const book = can(perms, "scheduling", "create");
  const [all, sources, reps] = await Promise.all([
    db.opportunity.findMany({
      where: { stage: { key: { in: ["new_lead", "contact_attempted"] } }, customer: { isTest: false } },
      orderBy: { createdAt: "desc" }, take: 300,
      include: { stage: true, leadSource: true, setter: { select: { name: true } }, customer: { select: { displayName: true, phone: true, email: true, billingCity: true } },
        activities: { where: { type: "contact_attempt" }, orderBy: { occurredAt: "desc" }, select: { body: true, occurredAt: true } } } }),
    db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    book ? listReps() : [],
  ]);
  const edit = can(perms, "leads", "edit");
  const fresh = (o: (typeof all)[number]) => o.stage.key === "new_lead";
  const counts = { all: all.length, new: all.filter(fresh).length, tried: all.filter((o) => !fresh(o)).length };
  const leads = all.filter((o) => (show === "all" || (show === "new") === fresh(o)) && (!sp.source || o.leadSourceId === sp.source));
  // Only sources that actually have a lead waiting get a chip, so the row stays short on a phone.
  const withLeads = sources.filter((s) => all.some((o) => o.leadSourceId === s.id));
  const href = (p: { show?: Show; source?: string }) => {
    const q = new URLSearchParams();
    const s = p.show ?? show, src = "source" in p ? p.source : sp.source;
    if (s !== "all") q.set("show", s);
    if (src) q.set("source", src);
    return `/new-leads${q.size ? `?${q}` : ""}`;
  };
  const chip = (on: boolean) => `shrink-0 rounded-full border px-3 py-1.5 text-sm ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">New leads <span className="text-lg font-normal text-slate-400">{all.length}</span></h1>
        {can(perms, "leads", "create") && <Link href="/leads" className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">➕ Book New Lead</Link>}
      </div>
      <p className="text-sm text-slate-500">Leads from the website, ads and events wait here until they&apos;re booked or closed. Call the newest first.</p>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(Object.keys(SHOW) as Show[]).map((k) => (
          <Link key={k} href={href({ show: k })} className={chip(show === k)}>{SHOW[k]} <span className="opacity-60">{counts[k]}</span></Link>
        ))}
        {withLeads.length > 1 && <span className="mx-1 w-px shrink-0 bg-slate-200" aria-hidden />}
        {withLeads.length > 1 && withLeads.map((s) => (
          <Link key={s.id} href={href({ source: sp.source === s.id ? undefined : s.id })} className={chip(sp.source === s.id)}>{s.name}</Link>
        ))}
      </div>

      <ul className="space-y-3">
        {leads.map((o) => {
          const isNew = fresh(o);
          const late = isNew && Date.now() - o.createdAt.getTime() > FLAG_MINUTES * 60_000;
          const where = o.customer.billingCity ? `${o.customer.billingCity} (${regionOf(o.customer.billingCity)})` : null;
          return (
            <li key={o.id} className={`space-y-3 rounded-xl border bg-white p-4 ${late ? "border-red-300" : "border-slate-200"}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/customers/${o.customerId}`} className="block truncate text-lg font-semibold text-slate-900 hover:text-violet-700">{o.customer.displayName}</Link>
                  <p className="text-sm text-slate-500">{[o.leadSource?.name ?? "No source", o.campaign, where].filter(Boolean).join(" · ")}</p>
                </div>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${isNew ? (late ? "bg-red-100 text-red-800" : "bg-sky-100 text-sky-800") : "bg-slate-100 text-slate-700"}`}>
                  {isNew ? `New · ${ago(o.createdAt)}` : `${o.activities.length} ${o.activities.length === 1 ? "try" : "tries"}`}</span>
              </div>
              {late && <p className="text-xs font-medium text-red-700">Not contacted yet. Came in {ago(o.createdAt)}.</p>}
              {!isNew && o.activities[0] && <p className="text-xs text-slate-500">Last: {o.activities[0].body} {ago(o.activities[0].occurredAt)}{o.setter ? ` (${o.setter.name})` : ""}</p>}

              <div className="grid grid-cols-3 gap-2">
                {o.customer.phone
                  ? <a href={`tel:${o.customer.phone}`} className="rounded-lg bg-violet-700 px-2 py-2.5 text-center text-sm font-medium text-white">📞 Call</a>
                  : <span className="rounded-lg bg-slate-100 px-2 py-2.5 text-center text-sm text-slate-400">No phone</span>}
                {o.customer.phone
                  ? <Link href={`/texts/${o.customerId}`} className="rounded-lg bg-violet-50 px-2 py-2.5 text-center text-sm font-medium text-violet-700">💬 Text</Link>
                  : <span className="rounded-lg bg-slate-100 px-2 py-2.5 text-center text-sm text-slate-400">💬 Text</span>}
                {o.customer.email
                  ? <a href={`mailto:${o.customer.email}`} className="rounded-lg bg-violet-50 px-2 py-2.5 text-center text-sm font-medium text-violet-700">✉️ Email</a>
                  : <span className="rounded-lg bg-slate-100 px-2 py-2.5 text-center text-sm text-slate-400">✉️ Email</span>}
              </div>
              {o.customer.phone && <p className="-mt-1 text-xs text-slate-500">{phone(o.customer.phone)}{o.customer.email ? ` · ${o.customer.email}` : ""}</p>}

              {edit && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(CONTACT_OUTCOMES).map(([k, label]) => (
                    <form key={k} action={logContactAction}><input type="hidden" name="opportunityId" value={o.id} /><input type="hidden" name="outcome" value={k} />
                      <button className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-50">{label}</button></form>
                  ))}
                  <details className="text-xs"><summary className="cursor-pointer list-none rounded-md border border-slate-300 px-2.5 py-1.5 text-red-700">Not interested</summary>
                    <form action={lostAction} className="mt-2 flex gap-2"><input type="hidden" name="opportunityId" value={o.id} />
                      <input name="reason" placeholder="Reason" className={input} /><button className="rounded-md border border-red-300 px-2 text-red-700">Close as lost</button></form>
                  </details>
                </div>
              )}
              {book && (
                <details><summary className="cursor-pointer text-sm font-medium text-teal-800">📅 Book appointment</summary>
                  <div className="mt-2 space-y-2">
                    <BookForm opportunityId={o.id} reps={reps} defaultRepId={o.ownerId} back="/new-leads" showMap /></div></details>
              )}
            </li>
          );
        })}
        {!leads.length && <li className="py-10 text-center text-slate-500">{all.length ? "No leads match this filter." : "All caught up. New leads from the website, ads and events show up here."}</li>}
      </ul>
    </div>
  );
}
