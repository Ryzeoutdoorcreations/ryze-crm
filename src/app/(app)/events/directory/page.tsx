import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { ListSearch } from "@/components/list-search";
import { shortDate } from "@/components/simple-list";
import { EventsTabs } from "@/components/events/events-tabs";
import { azAt, eventKey, eventStats, todayAz, HOME_OMIT } from "@/lib/events";

const key = eventKey;

/**
 * Every event Ryze has done or booked, once each (repeats are grouped by name, ignoring the year),
 * with all its contacts, so a repeat event can be booked again in one tap.
 */
export default async function EventDirectoryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { perms, user } = await requireAccess("events_directory");
  const term = ((await searchParams).q ?? "").trim();
  const t = { contains: term, mode: "insensitive" as const };
  const [events, staff] = await Promise.all([
    db.event.findMany({ where: term ? { OR: [{ name: t }, { venue: t }, { city: t }, { contacts: { some: { OR: [{ name: t }, { role: t }, { email: t }, { phone: { contains: term.replace(/\D/g, "") || term } }] } } }] } : {},
      orderBy: { startDay: "desc" }, include: { contacts: { orderBy: { order: "asc" } } }, take: 500 }),
    db.eventStaff.findUnique({ where: { userId: user.id }, omit: HOME_OMIT }),
  ]);
  const manage = can(perms, "events", "edit");
  const stats = manage ? (await eventStats(events.map((e) => e.id))).by : null;
  const today = todayAz();
  const groups = new Map<string, typeof events>();
  for (const e of events) groups.set(key(e.name), [...(groups.get(key(e.name)) ?? []), e]);
  const rows = [...groups.values()].map((list) => {
    const latest = list[0];
    const past = list.filter((e) => e.endDay < today && e.status !== "cancelled");
    const next = list.filter((e) => e.endDay >= today && e.status !== "cancelled").at(-1) ?? null;
    // Everyone we've dealt with for this event, newest first, without repeats.
    const seen = new Set<string>();
    const contacts = list.flatMap((e) => e.contacts).filter((c) => { const k = `${c.name.toLowerCase()}|${c.phone ?? c.email ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const s = stats ? list.reduce((a, e) => { const x = stats.get(e.id)!; return { leads: a.leads + x.leads, sold: a.sold + x.sold }; }, { leads: 0, sold: 0 }) : null;
    return { latest, times: past.length, lastDay: past[0]?.startDay ?? null, next, contacts, s };
  }).sort((a, b) => a.latest.name.localeCompare(b.latest.name));
  const day = (d: string) => shortDate(azAt(d, "12:00"));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Event directory</h1>
      <EventsTabs perms={perms} on="directory" onTeam={!!staff?.active} />
      <p className="text-sm text-slate-600">Every event we&apos;ve done or booked, with its contacts. {can(perms, "events", "create") ? "For a repeat event, tap Schedule again: everything is copied, and you pick the new days or make it repeat." : ""}</p>
      <ListSearch value={term} placeholder="Search event, venue, city or contact" />
      {!rows.length && <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">{term ? "No events match that search." : "No events yet."}</p>}
      <ul className="space-y-3">{rows.map((r) => (
        <li key={r.latest.id} className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Link href={`/events/${r.latest.id}`} className="font-semibold text-slate-900 hover:text-violet-700">{r.latest.name}</Link>
              <p className="text-sm text-slate-500">{[r.latest.venue, r.latest.city].filter(Boolean).join(" · ") || "No venue yet"}</p>
              <p className="text-xs text-slate-500">{[r.times ? `Done ${r.times}×, last ${day(r.lastDay!)}` : "Not done yet",
                r.next ? `next ${day(r.next.startDay)}` : null, r.s && r.s.leads ? `${r.s.leads} leads · ${r.s.sold} sold` : null].filter(Boolean).join(" · ")}</p>
            </div>
            {can(perms, "events", "create") && (
              <Link href={`/events/new?from=${r.latest.id}`} className="shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white active:bg-violet-800">Schedule again</Link>)}
          </div>
          {r.contacts.length > 0 ? (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3">{r.contacts.map((c) => (
              <li key={c.id} className="py-2 text-sm">
                <p className="font-medium text-slate-900">{c.name}{c.role && <span className="font-normal text-slate-500"> · {c.role}</span>}</p>
                <p className="flex flex-wrap gap-x-4">
                  {c.phone && <a href={`tel:${c.phone}`} className="text-violet-700">{phone(c.phone)}</a>}
                  {c.phone && <a href={`sms:${c.phone}`} className="text-violet-700">Text</a>}
                  {c.email && <a href={`mailto:${c.email}`} className="break-all text-violet-700">{c.email}</a>}</p>
                {c.notes && <p className="text-slate-500">{c.notes}</p>}
              </li>))}</ul>
          ) : <p className="mt-2 text-sm text-slate-400">No contacts saved.</p>}
        </li>))}</ul>
    </div>
  );
}
