import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { fieldCrewWhere } from "@/lib/crews";
import { usd } from "@/lib/format";
import { Directions } from "@/components/directions";
import { shortDate } from "@/components/simple-list";
import { INVOICE_STATUS, STATUS_STYLE } from "@/lib/invoices";
import { NewInvoiceForm } from "@/components/new-invoice-form";
import { PhotoBoard } from "@/components/photos/photo-board";
import { CheckInList } from "@/components/check-in-list";
import { CustomerUpdates } from "@/components/customer-updates";
import { pendingUpdates, updateSettings, UPDATE_KINDS } from "@/lib/customer-updates";
import { projectPanel, shortWhen } from "@/lib/projects";
import { ymd as azYmd } from "@/lib/day-map";
import { spanLabel } from "@/lib/visits";
import { COVERAGE, REPORTED_VIA, checkCategory, jobCoverage, lengthLabel, serviceState, warrantyConfig, warrantyStart } from "@/lib/warranty";
import { addServiceNoteAction, billAssessmentAction, cancelServiceCallAction, closeServiceCallAction, fixServiceCallAction, completeServiceVisitAction, editServiceVisitAction, scheduleServiceVisitAction, setCoverageAction,
  updateServiceCallAction } from "../actions";

const TZ = "America/Phoenix";
const input = "mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-base sm:text-sm";
const card = "rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const DOTS = { green: "bg-green-600", gray: "bg-slate-400", blue: "bg-sky-500", amber: "bg-amber-500" } as const;

export default async function ServiceCallPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("warranty");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const call = await db.serviceCall.findUnique({ where: { id }, include: {
    customer: { select: { id: true, displayName: true, phone: true, email: true } },
    originalJob: { select: { id: true, number: true, title: true, completedAt: true, stageEnteredAt: true, stage: { select: { key: true, name: true } } } },
    job: { select: { id: true, property: true, invoices: { orderBy: { number: "asc" } },
      visits: { orderBy: { startAt: "asc" }, include: { assignments: { include: { crewMember: { select: { name: true } } } } } } } } } });
  if (!call) notFound();
  await assertCustomer(session, call.customerId);
  const edit = can(perms, "warranty", "edit");
  const money = can(perms, "financials");
  const cfg = await warrantyConfig();
  const [cover, crews, panel, timeline, jobs, pendingUps, sentUps, ups, by] = await Promise.all([
    call.originalJob ? jobCoverage(call.originalJob.id, cfg) : null,
    edit ? db.crewMember.findMany({ where: fieldCrewWhere, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    projectPanel(session, call.jobId),
    db.activity.findMany({ where: { jobId: call.jobId, type: { in: ["job_note", "stage_change", "project_created", "visit_scheduled", "visit_moved", "invoice_created"] } },
      include: { user: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 60 }),
    edit ? db.job.findMany({ where: { customerId: call.customerId, serviceCall: { is: null } }, orderBy: { number: "desc" }, take: 20, select: { id: true, number: true, title: true } }) : [],
    pendingUpdates(call.jobId),
    db.jobCustomerUpdate.findMany({ where: { jobId: call.jobId }, orderBy: { sentAt: "desc" } }),
    updateSettings(),
    call.createdById ? db.user.findUnique({ where: { id: call.createdById }, select: { name: true } }) : null,
  ]);
  const fromCustomer = panel.board.photos.filter((x) => x.fromCustomer && x.jobId === call.jobId).reverse();
  const start = call.originalJob ? warrantyStart(call.originalJob) : null;
  const check = checkCategory(start, call.category, cfg.terms);
  const state = serviceState(call);
  const open = call.status === "open";
  const p = call.job.property;
  const addr = p ? [p.street1, p.street2, p.city, p.state, p.zip].filter(Boolean).join(", ") : "";
  const live = call.job.invoices.filter((i) => i.status !== "void");
  const feeBilled = live.some((i) => /assessment fee/i.test(i.subject ?? ""));
  const sms = call.customer.phone ? `sms:${call.customer.phone}` : null;

  const verdict = !call.originalJob ? { tone: "slate", text: "Not linked to a Ryze project, so there's no warranty to check." }
    : !check.term ? { tone: "slate", text: "Pick the product below to check the warranty." }
    : !start ? { tone: "amber", text: `${check.term.label}: ${lengthLabel(check.term)}, but job #${call.originalJob.number} isn't completed yet, so the warranty hasn't started.` }
    : check.covered ? { tone: "green", text: `Under warranty. ${check.term.label}: ${lengthLabel(check.term)}${check.endsAt ? `, until ${shortDate(check.endsAt)}` : ""}.` }
    : { tone: "red", text: `Warranty ended ${shortDate(check.endsAt)}. ${check.term.label}: ${lengthLabel(check.term)} from ${shortDate(start)}.` };
  const tone = { green: "border-green-200 bg-green-50 text-green-900", red: "border-red-200 bg-red-50 text-red-900", amber: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-slate-50 text-slate-700" }[verdict.tone];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/service" className="text-sm text-violet-700 hover:underline">‹ Service calls</Link>
        <span className="ml-auto flex items-center gap-1.5 text-sm text-slate-600"><span className={`h-2.5 w-2.5 rounded-sm ${DOTS[state.dot]}`} />{state.label}</span>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Service #{call.number}</h1>
        <Link href={`/customers/${call.customer.id}`} className="text-lg font-semibold text-slate-800 hover:text-violet-700">{call.customer.displayName}</Link>
        {addr && <p><Directions address={addr} className="text-left text-sm text-slate-600 hover:underline">{addr}</Directions></p>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm font-medium">
        {call.customer.phone ? <a href={`tel:${call.customer.phone}`} className="rounded-xl border border-slate-200 bg-white py-2.5 text-center text-violet-700 active:bg-slate-100">Call</a> : <span className="rounded-xl border border-slate-100 py-2.5 text-center text-slate-300">Call</span>}
        {sms ? <a href={sms} className="rounded-xl border border-slate-200 bg-white py-2.5 text-center text-violet-700 active:bg-slate-100">Text</a> : <span className="rounded-xl border border-slate-100 py-2.5 text-center text-slate-300">Text</span>}
        {addr ? <Directions address={addr} className="rounded-xl border border-slate-200 bg-white py-2.5 text-center text-violet-700 active:bg-slate-100">Directions</Directions> : <span className="rounded-xl border border-slate-100 py-2.5 text-center text-slate-300">Directions</span>}
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className={`${card} space-y-2`}>
        <h2 className="font-semibold text-slate-900">The problem</h2>
        <p className="whitespace-pre-wrap text-slate-800">{call.issue}</p>
        <p className="text-xs text-slate-500">Opened {shortWhen(call.createdAt)}{by ? ` by ${by.name}` : ""}{call.reportedVia ? ` · ${REPORTED_VIA[call.reportedVia as keyof typeof REPORTED_VIA] ?? call.reportedVia}` : ""}</p>
        {fromCustomer.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-600">📷 {fromCustomer.length} {fromCustomer.length === 1 ? "photo" : "photos"} from the customer</p>
            <ul className="flex flex-wrap gap-2">{fromCustomer.map((x) => (
              <li key={x.id}><a href="#photos" className="block h-20 w-20 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/job-photos/${x.id}?v=${x.v}&thumb=1`} alt="Photo from the customer" loading="lazy" className="h-full w-full object-cover" /></a></li>))}</ul>
          </div>)}
        {call.resolution && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900"><b>{call.status === "cancelled" ? "Cancelled" : "Fixed"}:</b> {call.resolution}</p>}
      </section>

      <section id="warranty" className={`${card} space-y-3`}>
        <h2 className="font-semibold text-slate-900">Warranty</h2>
        <p className={`rounded-lg border px-3 py-2 text-sm font-medium ${tone}`}>{verdict.text}</p>
        {call.originalJob && (
          <p className="text-sm text-slate-600">Project: <Link href={`/jobs/${call.originalJob.id}`} className="text-violet-700 hover:underline">Job #{call.originalJob.number}{call.originalJob.title ? ` · ${call.originalJob.title}` : ""}</Link>
            {start ? ` · completed ${shortDate(start)}` : ` · ${call.originalJob.stage?.name ?? ""}`}</p>
        )}
        {cover && cover.rows.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 text-sm">{cover.rows.map((r) => (
            <li key={r.key} className={`flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 ${r.key === call.category ? "bg-violet-50" : ""}`}>
              <span><b className="font-medium text-slate-900">{r.label}</b> <span className="text-slate-500">· {r.length}</span></span>
              <span className={r.covered ? "text-green-700" : "text-slate-500"}>{!cover.start ? "Not started" : r.endsAt ? `${r.covered ? "Until" : "Ended"} ${shortDate(r.endsAt)}` : "Lifetime"}</span>
            </li>))}</ul>
        )}
        {cfg.exclusions && <p className="text-xs text-slate-500">{cfg.exclusions}</p>}
        {edit && (
          <div>
            <p className="mb-1.5 text-xs text-slate-500">Is this covered?</p>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(COVERAGE) as (keyof typeof COVERAGE)[]).map((k) => (
                <form key={k} action={setCoverageAction}><input type="hidden" name="id" value={call.id} /><input type="hidden" name="coverage" value={k} />
                  <button className={`h-full w-full rounded-lg border px-2 py-2 text-sm font-medium ${call.coverage === k
                    ? k === "warranty" ? "border-green-600 bg-green-600 text-white" : k === "billable" ? "border-amber-600 bg-amber-600 text-white" : "border-slate-700 bg-slate-700 text-white"
                    : "border-slate-300 bg-white text-slate-700"}`}>{k === "check" ? "Not sure yet" : k === "warranty" ? "Warranty" : "Not covered"}</button></form>))}
            </div>
          </div>
        )}
        {call.coverage === "billable" && (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-3 text-sm">
            <p className="text-amber-900"><b>Not covered:</b> a {usd(cfg.assessmentFee)} assessment fee, plus labor and materials for the repair.</p>
            {money && can(perms, "financials", "create") && edit && !feeBilled && (
              <form action={billAssessmentAction}><input type="hidden" name="id" value={call.id} />
                <button className="rounded-lg bg-amber-600 px-3 py-2 font-medium text-white">Bill the {usd(cfg.assessmentFee)} assessment fee</button></form>
            )}
            {feeBilled && <p className="text-amber-900">✓ Assessment fee invoiced (see Invoices below).</p>}
            {money && can(perms, "financials", "create") && <NewInvoiceForm customerId={call.customerId} jobId={call.jobId} back={`/service/${call.id}`} defaultKind="standard" />}
            {!money && <p className="text-xs text-amber-800">Ask the office to invoice the fee and the repair.</p>}
          </div>
        )}
        {edit && (
          <details className="text-sm">
            <summary className="cursor-pointer text-violet-700">Change the project, product or problem</summary>
            <form action={updateServiceCallAction} className="mt-2 space-y-2">
              <input type="hidden" name="id" value={call.id} />
              <label className="block text-xs text-slate-600">Project<select name="originalJobId" defaultValue={call.originalJobId ?? ""} className={`${input} w-full`}>
                <option value="">Not a Ryze project</option>{jobs.map((j) => <option key={j.id} value={j.id}>Job #{j.number}{j.title ? ` · ${j.title}` : ""}</option>)}</select></label>
              <label className="block text-xs text-slate-600">Product<select name="category" defaultValue={call.category ?? ""} className={`${input} w-full`}>
                <option value="">Not sure yet</option>{cfg.terms.map((t) => <option key={t.key} value={t.key}>{t.label} · {lengthLabel(t)}</option>)}</select></label>
              <label className="block text-xs text-slate-600">Problem<textarea name="issue" rows={3} defaultValue={call.issue} className={`${input} w-full`} /></label>
              <button className="rounded-lg bg-slate-900 px-4 py-2 font-medium text-white">Save</button>
            </form>
          </details>
        )}
      </section>

      <section id="visits" className={`${card} space-y-3`}>
        <h2 className="font-semibold text-slate-900">Visits <span className="text-sm font-normal text-slate-400">{call.job.visits.length}</span></h2>
        {call.job.visits.length ? (
          <ul className="divide-y divide-slate-100 text-sm">{call.job.visits.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><b className="font-medium">{v.startAt ? spanLabel(v.startAt, v.endAt, v.allDay) : "Not scheduled"}</b>
                <span className="block text-xs text-slate-500">{v.assignments.map((a) => a.crewMember.name).join(", ") || "No crew"}{v.instructions ? ` · ${v.instructions}` : ""}</span></span>
              <span className="flex items-center gap-2">
                {v.completedAt && <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800">Done</span>}
                {edit && v.startAt && <form action={completeServiceVisitAction}><input type="hidden" name="id" value={call.id} /><input type="hidden" name="visitId" value={v.id} /><input type="hidden" name="done" value={v.completedAt ? "0" : "1"} />
                  <button className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700">{v.completedAt ? "Reopen" : "Mark done"}</button></form>}
                {v.startAt && !v.completedAt && <Link href={`/production/calendar?view=week&day=${azYmd(v.startAt)}`} className="text-xs text-violet-700 hover:underline">Calendar</Link>}
              </span>
              {edit && open && v.startAt && !v.completedAt && (
                <details className="basis-full">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-violet-300 px-3 py-2 text-sm font-medium text-violet-800">✏️ Edit date &amp; time</summary>
                  <form action={editServiceVisitAction} className="mt-2 space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
                    <input type="hidden" name="id" value={call.id} /><input type="hidden" name="visitId" value={v.id} />
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <label className="col-span-2 text-xs text-slate-600 sm:col-span-1">Day<input type="date" name="day" required defaultValue={azYmd(v.startAt)} className={`${input} w-full min-w-0`} /></label>
                      <label className="min-w-0 text-xs text-slate-600">Arrive<input type="time" name="time" required defaultValue={v.allDay ? "08:00" : hhmm(v.startAt)} className={`${input} w-full min-w-0`} /></label>
                      <label className="min-w-0 text-xs text-slate-600">Done by<input type="time" name="endTime" required defaultValue={v.allDay || !v.endAt ? "" : hhmm(v.endAt)} className={`${input} w-full min-w-0`} /></label>
                    </div>
                    <button className="w-full rounded-lg bg-violet-700 px-4 py-2.5 font-medium text-white sm:w-auto">Save changes</button>
                    <p className="text-xs text-slate-500">{ups.mode === "auto" ? "If the day or arrive time changes, the customer gets a text and email with the new one." : ups.mode === "manual" ? "You can send the customer the new time below." : "Customer updates are off."} The crew stays the same.</p>
                  </form>
                </details>
              )}
            </li>))}</ul>
        ) : <p className="text-sm text-slate-500">No visit booked yet.</p>}
        {edit && open && (
          <details className="rounded-lg border border-violet-200 bg-violet-50/40 px-4 py-3 text-sm" open={!call.job.visits.some((v) => !v.completedAt)}>
            <summary className="cursor-pointer font-medium text-violet-800">+ Book a service visit</summary>
            <form action={scheduleServiceVisitAction} className="mt-3 space-y-3">
              <input type="hidden" name="id" value={call.id} />
              <input type="hidden" name="days" value="1" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="col-span-2 text-xs text-slate-600 sm:col-span-1">Day<input type="date" name="day" required className={`${input} w-full`} /></label>
                <label className="text-xs text-slate-600">Arrive<input type="time" name="time" defaultValue="08:00" className={`${input} w-full`} /></label>
                <label className="text-xs text-slate-600">Done by<input type="time" name="endTime" defaultValue="10:00" className={`${input} w-full`} /></label>
              </div>
              <fieldset><legend className="mb-1 text-xs text-slate-600">Crew</legend>
                <div className="flex flex-wrap gap-2">{crews.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm has-[:checked]:border-violet-500 has-[:checked]:bg-violet-100">
                    <input type="checkbox" name="crewIds" value={c.id} className="accent-violet-700" />{c.name}</label>))}
                  {!crews.length && <span className="text-xs text-slate-500">No field crew yet. Add them in Settings › Crews.</span>}</div>
              </fieldset>
              <label className="block text-xs text-slate-600">Work order for the crew<textarea name="instructions" rows={2} defaultValue={call.issue} className={`${input} w-full`} /></label>
              <button className="w-full rounded-lg bg-violet-700 px-4 py-2.5 font-medium text-white sm:w-auto">Book visit</button>
              <p className="text-xs text-slate-500">{ups.mode === "auto" ? "The customer gets a text and email with the day and time." : ups.mode === "manual" ? "You can send the customer the day and time below." : "Customer updates are off."} The crew sees it in My jobs with the address and work order, no prices.</p>
            </form>
          </details>
        )}
      </section>

      {(pendingUps.length > 0 || sentUps.length > 0) && (
        <section className={`${card} space-y-2`}>
          <h2 className="font-semibold text-slate-900">Customer updates</h2>
          <CustomerUpdates jobId={call.jobId} canSend={can(perms, "projects", "edit")} mode={ups.mode} channels="by text + email" emptyText="Nothing to send yet."
            pending={pendingUps.map((x) => ({ kind: x.kind, label: UPDATE_KINDS[x.kind], body: x.body }))}
            sent={sentUps.map((u) => ({ id: u.id, label: UPDATE_KINDS[u.kind as keyof typeof UPDATE_KINDS] ?? u.kind, body: u.body, when: shortWhen(u.sentAt), channels: u.channels, by: null }))} />
        </section>
      )}

      <section id="photos" className={`${card} space-y-2`}>
        <h2 className="font-semibold text-slate-900">Photos <span className="text-sm font-normal text-slate-400">{panel.board.photos.length}</span></h2>
        <PhotoBoard photos={panel.board.photos} requirements={panel.board.requirements} customerId={panel.board.customerId} jobId={call.jobId} access={edit && can(perms, "production", "edit") ? "manage" : "view"} tags={["before", "during", "after", "issue"]} defaultTag="before" />
        {panel.checkIns.length > 0 && <CheckInList checkIns={panel.checkIns} photos={panel.photos} />}
      </section>

      <section className={`${card} space-y-3`}>
        <h2 className="font-semibold text-slate-900">Notes</h2>
        {edit && (
          <form action={addServiceNoteAction} className="flex gap-2">
            <input type="hidden" name="id" value={call.id} />
            <textarea name="body" rows={2} required placeholder="e.g. Called customer, crew will bring 2 sq ft of turf" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <button className="rounded-lg bg-slate-900 px-4 text-sm text-white">Save</button>
          </form>
        )}
        <ul className="space-y-2 text-sm">{timeline.map((a) => a.type === "job_note" ? (
          <li key={a.id} className="rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2">
            <p className="whitespace-pre-wrap text-slate-800">{a.body}</p>
            <p className="mt-1 text-xs text-slate-500">{a.user?.name ?? "System"} · {shortWhen(a.occurredAt)}</p>
          </li>
        ) : (
          <li key={a.id} className="px-3 text-xs text-slate-500">{shortWhen(a.occurredAt)} · {a.user?.name ?? "System"} · {a.body?.replace(/^Project #\d+: /, "Stage: ")}</li>
        ))}</ul>
      </section>

      {money && live.length > 0 && (
        <section className={`${card} space-y-2`}>
          <h2 className="font-semibold text-slate-900">Invoices</h2>
          <ul className="divide-y divide-slate-100 text-sm">{call.job.invoices.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link href={`/invoices/${i.id}`} className="text-violet-700 hover:underline">#{i.number} {i.subject}</Link>
              <span className="flex items-center gap-2"><span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLE[i.status] ?? ""}`}>{INVOICE_STATUS[i.status] ?? i.status}</span>
                <b className="tabular-nums">{usd(i.total, 2)}</b></span>
            </li>))}</ul>
        </section>
      )}

      {edit && (open ? (
        <section className={`${card} space-y-2`}>
          <h2 className="font-semibold text-slate-900">Close the call</h2>
          <form action={closeServiceCallAction} className="space-y-2">
            <input type="hidden" name="id" value={call.id} />
            <textarea name="resolution" rows={2} placeholder="What was done? e.g. Re-glued 6 ft of seam, added infill" className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <button formAction={fixServiceCallAction} className="rounded-lg bg-green-700 px-4 py-2.5 font-medium text-white">✓ Mark fixed</button>
              <button formAction={cancelServiceCallAction} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700">Cancel call</button>
            </div>
          </form>
        </section>
      ) : (
        <form action={closeServiceCallAction} className="text-center"><input type="hidden" name="id" value={call.id} /><input type="hidden" name="status" value="open" />
          <button className="text-sm text-violet-700 hover:underline">Reopen this service call</button></form>
      ))}
    </div>
  );
}
