import { after } from "next/server";
import Link from "next/link";
import { runAutomationsIfDue } from "@/lib/automations";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can, canConfirmAppointments } from "@/lib/permissions";
import { phone } from "@/lib/format";
import { listReps } from "@/lib/reps";
import { CONTACT_OUTCOMES, decides, isFollowUp, salesStagesForLeads, sweepCancelledLeads } from "@/lib/leads";
import { regionOf } from "@/lib/geo";
import { taskWhen } from "@/lib/tasks";
import { FOLLOW_UP_HOW, isFollowUpHow } from "@/lib/follow-ups";
import { isQualified, qualifyingLine, type QualRead } from "@/lib/qualify";
import { BookForm } from "@/components/book-form";
import { LeadBoard, type LeadCard, type LeadColumn, type LeadFollowUp } from "@/components/lead-board";
import { CallButton } from "@/components/call-button";
import { canMergeCustomers, duplicatesFor, whyText } from "@/lib/customer-merge";
import { callOutcomeAction, confirmLeadAction, issueUnconfirmedLeadAction, logContactAction, logTryAction, lostAction, moveLeadAction, sendLeadToSalesAction } from "../leads/actions";

/**
 * New leads (David, 2026-12-02): every lead that comes in on its own (website and Google forms, Meta and Google LSA
 * through GoHighLevel, the events team, anyone added without an appointment) lands here until a setter books it or
 * closes it. Booking a lead by hand is a separate screen, Book New Lead (/leads).
 * A lead leaves this list once it has an appointment (Appointment Scheduled) or is closed as lost.
 * The Board view is the lead pipeline: New → Attempting → Follow up → Booked / Not interested. Cards move on their own
 * as setters work them (a logged call moves New to Attempting, "Talked, follow up later" to Follow up, a booking to Booked).
 * Booked waits for office staff to confirm the appointment with the customer (David, 2026-12-02). Confirming moves the deal to
 * Appointment Confirmed: it leaves this board, shows in the Sales pipeline, and can be given a rep on Assign Sales Appointment.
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
/** Not interested shows the recent ones only, so the board stays about leads in motion. */
const RECENT_DAYS = 14, DONE_LIMIT = 30;
const tries = (acts: { type: string }[]) => acts.filter((a) => a.type === "contact_attempt");
type Show = keyof typeof SHOW;

/** The lead's next follow-up: the client's earliest open follow-up task (⏰ Schedule follow-up, or the no-sale check-in's). */
async function nextFollowUps(opps: { id: string; customerId: string }[]) {
  const out = new Map<string, LeadFollowUp>();
  if (!opps.length) return out;
  const tasks = await db.task.findMany({ where: { customerId: { in: [...new Set(opps.map((o) => o.customerId))] }, followUp: { not: null }, completedAt: null },
    orderBy: { dueAt: "asc" }, select: { customerId: true, dueAt: true, hasTime: true, followUp: true } });
  const first = new Map<string, (typeof tasks)[number]>();
  for (const t of tasks) if (t.customerId && !first.has(t.customerId)) first.set(t.customerId, t);
  const now = Date.now();
  for (const o of opps) {
    const t = first.get(o.customerId);
    if (!t) continue;
    const at = t.dueAt, hasTime = t.hasTime;
    const how = isFollowUpHow(t.followUp) ? FOLLOW_UP_HOW[t.followUp].toLowerCase() : "call";
    // "Any time that day" ones are only late once the day is over.
    const overdue = hasTime ? at.getTime() < now : at.getTime() + 12 * 3_600_000 < now;
    out.set(o.id, { at: at.toISOString(), label: `${how === "visit" ? "Visit" : `${how[0].toUpperCase()}${how.slice(1)} back`} ${taskWhen(at, hasTime)}`, overdue });
  }
  return out;
}
const soonest = (a: LeadCard, b: LeadCard) => (a.followUp ? Date.parse(a.followUp.at) : Infinity) - (b.followUp ? Date.parse(b.followUp.at) : Infinity);
const FollowUpTag = ({ f }: { f: LeadFollowUp }) => (
  <p className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${f.overdue ? "bg-red-50 text-red-800 ring-red-300" : "bg-amber-50 text-amber-900 ring-amber-300"}`}>⏰ {f.label}{f.overdue ? " · overdue" : ""}</p>);

export default async function NewLeadsPage({ searchParams }: { searchParams: Promise<{ source?: string; show?: string; error?: string; view?: string; book?: string; merged?: string }> }) {
  const session = await requireAccess("leads");
  const { perms } = session;
  after(runAutomationsIfDue);
  const sp = await searchParams;
  const show: Show = sp.show === "new" || sp.show === "tried" ? sp.show : "all";
  // Board (the lead pipeline) is what people see first (David, 2026-12-02); ?view=list for the list.
  const board = sp.view !== "list";
  const book = can(perms, "scheduling", "create");
  // Send to Sales pipeline (2026-12-10): needs both moving leads and moving deals.
  const toSales = board && can(perms, "leads", "edit") && can(perms, "pipeline", "edit");
  // Leads whose appointment was cancelled go back to Follow up (David, 2026-12-08); this catches any still sitting in Booked.
  await sweepCancelledLeads().catch((e) => console.error("lead sweep", e));
  const [all, sources, reps, salesStages] = await Promise.all([
    db.opportunity.findMany({
      where: { stage: { key: { in: ["new_lead", "contact_attempted"] } }, customer: { isTest: false } },
      orderBy: { createdAt: "desc" }, take: 300,
      include: { stage: true, leadSource: true, setter: { select: { name: true } }, customer: { select: { displayName: true, phone: true, email: true, billingCity: true } },
        activities: { where: { type: { in: ["contact_attempt", "follow_up", "lead_moved"] } }, orderBy: { occurredAt: "desc" }, select: { type: true, body: true, occurredAt: true } } } }),
    db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    book || toSales ? listReps() : [],
    toSales ? salesStagesForLeads() : [],
  ]);
  const sales = toSales && salesStages.length ? { stages: salesStages, reps, onSend: sendLeadToSalesAction,
    // A rep is already working it, so most have met the customer: Appointment Ran, if that stage is there.
    defaultStage: salesStages.find((s) => s.key === "appt_ran")?.key ?? salesStages[0].key } : null;
  const since = new Date(Date.now() - RECENT_DAYS * 86_400_000);
  const doneWhere = { customer: { isTest: false }, ...(sp.source ? { leadSourceId: sp.source } : {}) };
  const doneInclude = { leadSource: { select: { name: true } }, customer: { select: { displayName: true, phone: true, billingCity: true } },
    appointments: { where: { status: "scheduled" }, orderBy: { startAt: "asc" as const }, take: 1, select: { id: true, startAt: true } } };
  // Booked: every lead with an appointment not confirmed yet. Not interested: closed as lost without a sales visit (no appointment, or only cancelled ones; last two weeks).
  // Confirmed: confirmed in the last two weeks (they're in the Sales pipeline now, waiting for or with a rep).
  const confirmedWhere = { ...doneWhere, stage: { key: "appt_confirmed" }, stageEnteredAt: { gte: since } };
  const confirmedInclude = { ...doneInclude, owner: { select: { name: true } }, appointments: { where: { status: "confirmed" }, orderBy: { startAt: "asc" as const }, take: 1, select: { id: true, startAt: true, unconfirmedIssued: true } } };
  const [[confirmed, confirmedCount], [booked, lost, bookedCount, lostCount]] = await Promise.all([board ? Promise.all([
    db.opportunity.findMany({ where: confirmedWhere, orderBy: { stageEnteredAt: "desc" }, take: DONE_LIMIT, include: confirmedInclude }),
    db.opportunity.count({ where: confirmedWhere }),
  ]) : [[], 0] as const, board ? Promise.all([
    db.opportunity.findMany({ where: { ...doneWhere, stage: { key: "appt_scheduled" } }, orderBy: { stageEnteredAt: "asc" }, take: 100, include: doneInclude }),
    db.opportunity.findMany({ where: { ...doneWhere, stage: { key: "closed_lost" }, appointments: { every: { status: "cancelled" } }, stageEnteredAt: { gte: since } }, orderBy: { stageEnteredAt: "desc" }, take: DONE_LIMIT, include: doneInclude }),
    db.opportunity.count({ where: { ...doneWhere, stage: { key: "appt_scheduled" } } }),
    db.opportunity.count({ where: { ...doneWhere, stage: { key: "closed_lost" }, appointments: { every: { status: "cancelled" } }, stageEnteredAt: { gte: since } } }),
  ]) : [[], [], 0, 0] as const]);
  const edit = can(perms, "leads", "edit");
  // Ron (2026-12-11): the follow-up date + time right on the card, so nobody has to open each lead to see when to call back.
  // Ron (2026-12-12): flag leads that look like someone already in RyzeOS (same phone, email or name), with a Merge link.
  const canMerge = canMergeCustomers(session);
  const onBoard = [...all, ...booked, ...confirmed];
  const [followUps, dupMap] = await Promise.all([nextFollowUps(onBoard),
    duplicatesFor(onBoard.map((o) => o.customerId)).catch((e) => { console.error("duplicates", e); return new Map() as Awaited<ReturnType<typeof duplicatesFor>>; })]);
  const dupOf = (customerId: string) => { const d = dupMap.get(customerId); return d?.length ? { id: d[0].id, name: d[0].displayName, why: whyText(d[0].why), more: d.length - 1 } : null; };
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
    if (!board) q.set("view", "list");
    return `/new-leads${q.size ? `?${q}` : ""}`;
  };
  const viewHref = (b: boolean) => {
    const q = new URLSearchParams();
    if (!b) { q.set("view", "list"); if (show !== "all") q.set("show", show); }
    if (sp.source) q.set("source", sp.source);
    return `/new-leads${q.size ? `?${q}` : ""}`;
  };
  const card = (o: QualRead & { id: string; customerId: string; createdAt: Date; stageEnteredAt: Date; campaign: string | null; leadSource: { name: string } | null;
    customer: { displayName: string; phone: string | null; billingCity: string | null } }, extra: Partial<LeadCard> = {}): LeadCard => ({
    id: o.id, customerId: o.customerId, name: o.customer.displayName, phone: o.customer.phone, source: [o.leadSource?.name ?? "No source", o.campaign].filter(Boolean).join(" · "),
    city: o.customer.billingCity, since: o.stageEnteredAt.toISOString(), late: false, note: null, qualified: isQualified(o), qual: qualifyingLine(o) || null, followUp: followUps.get(o.id) ?? null, dup: dupOf(o.customerId), ...extra });
  const open = all.filter((o) => !sp.source || o.leadSourceId === sp.source);
  const fmt = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const newCards = open.filter(fresh).map((o) => card(o, { since: o.createdAt.toISOString(), late: Date.now() - o.createdAt.getTime() > FLAG_MINUTES * 60_000 }));
  const tried = open.filter((o) => !fresh(o)), follow = tried.filter((o) => isFollowUp(decides(o.activities))), attempting = tried.filter((o) => !isFollowUp(decides(o.activities)));
  const lastTry = (o: (typeof all)[number]) => card(o, { since: (o.activities[0]?.occurredAt ?? o.stageEnteredAt).toISOString(),
    note: o.activities[0] ? [tries(o.activities).length ? `${tries(o.activities).length} ${tries(o.activities).length === 1 ? "try" : "tries"}` : null, `last: ${o.activities[0].body}`].filter(Boolean).join(" · ") : null });
  const columns: LeadColumn[] = [
    { key: "new", name: "New", color: "#0ea5e9", hint: "Not contacted yet", count: newCards.length, cards: newCards },
    { key: "attempting", name: "Attempting", color: "#06b6d4", hint: "Called or texted, no answer", count: attempting.length, cards: attempting.map(lastTry) },
    { key: "follow_up", name: "Follow up", color: "#eab308", hint: "Talked, call back later · soonest call-back first", count: follow.length, cards: follow.map(lastTry).sort(soonest) },
    { key: "booked", name: "Booked", color: "#14b8a6", hint: "Waiting for office to confirm", count: bookedCount,
      cards: [...booked].sort((a, b) => (a.appointments[0]?.startAt.getTime() ?? Infinity) - (b.appointments[0]?.startAt.getTime() ?? Infinity))
        .map((o) => card(o, { note: o.appointments[0] ? `Appointment ${fmt(o.appointments[0].startAt)}` : null, appointmentId: o.appointments[0]?.id ?? null })) },
    { key: "confirmed", name: "Confirmed", color: "#10b981", hint: "Now in Sales pipeline, ready for a rep", count: confirmedCount,
      cards: confirmed.map((o) => card(o, { note: [o.appointments[0] ? `Appointment ${fmt(o.appointments[0].startAt)}` : null, o.owner ? `Rep: ${o.owner.name}` : "No rep yet"].filter(Boolean).join(" · "), unconfirmed: !!o.appointments[0]?.unconfirmedIssued })) },
    { key: "lost", name: "Not interested", color: "#94a3b8", hint: `Last ${RECENT_DAYS} days`, count: lostCount, cards: lost.map((o) => card(o, { note: o.lostReason })) },
  ];
  const chip = (on: boolean) => `shrink-0 rounded-full border px-3 py-1.5 text-sm ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`;

  return (
    <div className={`space-y-4 ${board ? "" : "max-w-5xl"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Lead pipeline <span className="text-lg font-normal text-slate-400">{all.length}</span></h1>
        {can(perms, "leads", "create") && <Link href="/leads" className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">➕ Book New Lead</Link>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{board ? "Drag a lead, or use Move to. Every 📞 Call tap and every text you send counts as a try (use ＋ Log a call or text for ones made from your own phone). Cards move on their own when you log a call or book, and a canceled appointment sends the lead back to Follow up. Moving a booked lead to Confirmed sends it to the Sales pipeline for a rep. If the customer never confirmed but the rep is still going, tap ⚠ Unconfirmed issued." + (toSales ? " A lead a rep is already working can go straight to the Sales pipeline: Move to › 💼 Sales pipeline…" : "") : "Leads from the website, ads and events wait here until they're booked or closed. Call the newest first."}</p>
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm" role="tablist">
          <Link href={viewHref(false)} className={`rounded-md px-3 py-1 ${!board ? "bg-slate-900 text-white" : "text-slate-700"}`}>☰ List</Link>
          <Link href={viewHref(true)} className={`rounded-md px-3 py-1 ${board ? "bg-slate-900 text-white" : "text-slate-700"}`}>▦ Board</Link>
        </div>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {sp.merged && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">Merged {sp.merged}. Everything is on one record now.</p>}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {board && <Link href={href({ source: undefined })} className={chip(!sp.source)}>All sources</Link>}
        {!board && (Object.keys(SHOW) as Show[]).map((k) => (
          <Link key={k} href={href({ show: k })} className={chip(show === k)}>{SHOW[k]} <span className="opacity-60">{counts[k]}</span></Link>
        ))}
        {!board && withLeads.length > 1 && <span className="mx-1 w-px shrink-0 bg-slate-200" aria-hidden />}
        {withLeads.length > 1 && withLeads.map((s) => (
          <Link key={s.id} href={href({ source: sp.source === s.id ? undefined : s.id })} className={chip(sp.source === s.id)}>{s.name}</Link>
        ))}
      </div>

      {board ? <LeadBoard columns={columns} canEdit={edit} canFollowUp={can(perms, "scheduling")} canMerge={canMerge} canConfirm={canConfirmAppointments(perms, session.user.role.key)} onMove={moveLeadAction} onConfirm={confirmLeadAction} onUnconfirmed={issueUnconfirmedLeadAction} onCallOutcome={callOutcomeAction} onLogTry={logTryAction} sales={sales} /> : <ul className="space-y-3">
        {leads.map((o) => {
          const isNew = fresh(o);
          const late = isNew && Date.now() - o.createdAt.getTime() > FLAG_MINUTES * 60_000;
          const where = o.customer.billingCity ? `${o.customer.billingCity} (${regionOf(o.customer.billingCity)})` : null;
          return (
            <li key={o.id} id={`lead-${o.id}`} className={`scroll-mt-20 space-y-3 rounded-xl border bg-white p-4 ${late ? "border-red-300" : "border-slate-200"}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/customers/${o.customerId}`} className="block truncate text-lg font-semibold text-slate-900 hover:text-violet-700">{o.customer.displayName}</Link>
                  <p className="text-sm text-slate-500">{[o.leadSource?.name ?? "No source", o.campaign, where].filter(Boolean).join(" · ")}</p>
                  {(isQualified(o) || qualifyingLine(o)) && <p className="mt-1 text-xs text-slate-600">
                    {isQualified(o) && <span className="mr-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300">⭐ Qualified</span>}
                    {qualifyingLine(o)}</p>}
                </div>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${isNew ? (late ? "bg-red-100 text-red-800" : "bg-sky-100 text-sky-800") : "bg-slate-100 text-slate-700"}`}>
                  {isNew ? `New · ${ago(o.createdAt)}` : `${tries(o.activities).length} ${tries(o.activities).length === 1 ? "try" : "tries"}`}</span>
              </div>
              {late && <p className="text-xs font-medium text-red-700">Not contacted yet. Came in {ago(o.createdAt)}.</p>}
              {followUps.get(o.id) && <FollowUpTag f={followUps.get(o.id)!} />}
              {(() => { const d = dupOf(o.customerId); return d && (canMerge
                ? <Link href={`/merge?a=${o.customerId}&b=${d.id}&back=${encodeURIComponent("/new-leads?view=list")}`} className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="min-w-0 flex-1">⚠ Possible duplicate of <b>{d.name}</b> ({d.why}){d.more ? ` +${d.more} more` : ""}</span><span className="shrink-0 font-semibold text-violet-700">Merge</span></Link>
                : <p className="text-sm text-amber-900">⚠ Possible duplicate of {d.name} ({d.why})</p>); })()}
              {!isNew && o.activities[0] && <p className="text-xs text-slate-500">Last: {o.activities[0].body} {ago(o.activities[0].occurredAt)}{o.setter ? ` (${o.setter.name})` : ""}</p>}

              <div className="grid grid-cols-3 gap-2">
                {o.customer.phone
                  ? <CallButton phone={o.customer.phone} opportunityId={o.id} name={o.customer.displayName} onOutcome={edit ? callOutcomeAction : undefined} className="rounded-lg bg-violet-700 px-2 py-2.5 text-center text-sm font-medium text-white">📞 Call</CallButton>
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
                <details open={sp.book === o.id}><summary className="cursor-pointer text-sm font-medium text-teal-800">📅 Book appointment</summary>
                  <div className="mt-2 space-y-2">
                    <BookForm opportunityId={o.id} reps={reps} defaultRepId={o.ownerId} back="/new-leads?view=list" showMap /></div></details>
              )}
            </li>
          );
        })}
        {!leads.length && <li className="py-10 text-center text-slate-500">{all.length ? "No leads match this filter." : "All caught up. New leads from the website, ads and events show up here."}</li>}
      </ul>}
    </div>
  );
}
