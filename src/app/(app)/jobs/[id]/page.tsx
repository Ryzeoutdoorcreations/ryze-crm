import Link from "next/link";
import { AddressPicker } from "@/components/address-picker";
import { PROPERTY_ORDER, addressOption } from "@/lib/properties";
import JobberHistory from "@/components/jobber-history";
import { Directions } from "@/components/directions";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { fieldCrewWhere } from "@/lib/crews";
import { requireAccess } from "@/lib/auth";
import { can, canDeleteJob, canSeeCosts } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { date, daysSince, phone, usd } from "@/lib/format";
import { INVOICE_KINDS, INVOICE_STATUS, STATUS_STYLE, fromJobber, jobBalanceToBill, openInJobber } from "@/lib/invoices";
import { NewInvoiceForm } from "@/components/new-invoice-form";
import { FinancingCard } from "@/components/financing-card";
import { itemsOrderedAction, updateJobAction, voidAdjustmentAction } from "../actions";
import { orderAheadFor, TO_ORDER } from "@/lib/order-ahead";
import { jobAdjustments, CHARGE_TO } from "@/lib/adjustments";
import { DeductionForm } from "@/components/deduction-form";
import { JobWorkOrder } from "@/components/job-work-order";
import { JobBbqDesign } from "@/components/bbq/job-bbq-design";
import { JobStage } from "@/components/job-stage";
import { JobPurchaseOrders } from "@/components/job-purchase-orders";
import { completeVisitAction, scheduleVisitAction, setVisitCrewAction } from "../../production/calendar/actions";
import { ymd as azYmd } from "@/lib/day-map";
import { projectPanel } from "@/lib/projects";
import { JobChecklist } from "@/components/job-checklist";
import { PhotoBoard } from "@/components/photos/photo-board";
import { CheckInList } from "@/components/check-in-list";
import { NoteForm } from "@/components/offline/note-form";
import { PunchList } from "@/components/punch-list";
import { JobPermits } from "@/components/job-permits";
import { PERMIT_WAIT_DAYS } from "@/lib/permits";
import { CustomerUpdates } from "@/components/customer-updates";
import { pendingUpdates, updateSettings, UPDATE_KINDS } from "@/lib/customer-updates";
import { textingReady } from "@/lib/texting";
import { emailReady } from "@/lib/email";
import { shortWhen } from "@/lib/projects";
import { jobCoverage } from "@/lib/warranty";
import { shortDate } from "@/components/simple-list";
import { JobBills, JobProfitCard } from "@/components/job-bills";
import { canEditProfit, canManageBills, canSeeBills } from "@/lib/vendor-bills";
import { reviewStatusLabel } from "@/lib/reviews";
import { appliedInclude, canEditChangeOrders } from "@/lib/change-orders";
import { ChangeOrderBanner, ChangeOrderTick } from "@/components/change-order-banner";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";
const ymd = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) : "");
const time = (d: Date | null) => (d ? d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" }) : "");

export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; finok?: string; finerror?: string; adjok?: string; adjerror?: string }> }) {
  const session = await requireAccess("production");
  const { perms } = session;
  const { id } = await params;
  const sp = await searchParams;
  const job = await db.job.findUnique({ where: { id }, include: {
    customer: { select: { id: true, displayName: true, phone: true, email: true, reviewOptOut: true, properties: { orderBy: PROPERTY_ORDER }, assignedTo: { select: { name: true } } } }, property: true,
    opportunity: { select: { owner: { select: { name: true } } } }, stage: true, reviewRequest: true,
    projectManager: { select: { id: true, name: true } }, quote: { select: { id: true, number: true, title: true, contract: { select: { id: true, number: true } } } },
    visits: { orderBy: { startAt: "asc" }, include: { assignments: { include: { crewMember: { select: { name: true } } } } } },
    invoices: { orderBy: { number: "asc" } }, serviceCall: { select: { id: true } },
    serviceCallsAbout: { orderBy: { createdAt: "desc" }, select: { id: true, number: true, issue: true, status: true, createdAt: true } },
    changeOrders: appliedInclude } });
  if (!job) notFound();
  await assertCustomer(session, job.customerId);
  // A service call's work job: the service call page is the one to use.
  if (job.serviceCall && can(perms, "warranty")) redirect(`/service/${job.serviceCall.id}`);
  const cover = can(perms, "warranty") && !job.serviceCall ? await jobCoverage(job.id) : null;
  const showMoney = can(perms, "financials");
  const editable = can(perms, "production", "edit");
  // Who sold it (David 2026-12-15): the deal's rep (same one commission pays), else the client's sales rep.
  // Only roles that can open client profiles get the rep and the profile link (Field Crew / installers see the name only).
  const seesClient = can(perms, "customers");
  const soldBy = job.opportunity?.owner?.name ?? job.customer.assignedTo?.name ?? null;
  const [stages, users, toBill, timeline, crews, adj, pm, permits, pendingUps, sentUps, upSettings] = await Promise.all([
    editable ? db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } }) : [],
    editable ? db.user.findMany({ where: { deletedAt: null, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    showMoney ? jobBalanceToBill(job.id) : 0,
    db.activity.findMany({ where: { jobId: job.id, type: { in: ["job_note", "stage_change", "project_created", "visit_scheduled", "visit_moved"] } },
      include: { user: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 100 }),
    editable ? db.crewMember.findMany({ where: fieldCrewWhere, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    editable || showMoney ? jobAdjustments(job.id) : null,
    projectPanel(session, job.id),
    db.jobPermit.findMany({ where: { jobId: job.id }, orderBy: { createdAt: "asc" }, include: { files: { select: { id: true, name: true } } } }),
    pendingUpdates(job.id),
    db.jobCustomerUpdate.findMany({ where: { jobId: job.id }, orderBy: { sentAt: "desc" } }),
    updateSettings(),
  ]);
  // After photos are only "missing" once the crew reaches the photos step (or the job is done); before that they're due after install.
  const photoStep = pm.checklist.steps.findIndex((st) => st.kind === "photos");
  const afterPhotosDue = !!job.completedAt || (photoStep >= 0 && pm.checklist.steps.slice(0, photoStep).every((st) => st.done));
  const coEditor = canEditChangeOrders(perms);
  const pendingCos = coEditor ? await db.changeOrder.findMany({ where: { jobId: job.id, status: { in: ["draft", "sent", "viewed"] } }, orderBy: { number: "asc" }, select: { id: true, number: true, status: true } }) : [];
  const toOrder = job.stage?.key === TO_ORDER ? await orderAheadFor(job.quoteId) : null;
  const senders = sentUps.length ? await db.user.findMany({ where: { id: { in: sentUps.map((u) => u.sentById).filter(Boolean) as string[] } }, select: { id: true, name: true } }) : [];
  const via = [job.customer.phone && (await textingReady()) ? "text" : null, job.customer.email && (await emailReady()) ? "email" : null].filter(Boolean).join(" + ") || (job.customer.phone || job.customer.email ? "text / email (not connected here)" : "(no phone or email on file)");
  const noteCount = timeline.filter((a) => a.type === "job_note").length;
  const live = job.invoices.filter((i) => i.status !== "void");
  const invoiced = live.reduce((s, i) => s + Number(i.total), 0), paid = live.reduce((s, i) => s + Number(i.paid), 0);
  const addr = job.property ? [job.property.street1, job.property.street2, job.property.city, job.property.state, job.property.zip].filter(Boolean).join(", ") : "";
  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Job #{job.number}{job.title ? ` · ${job.title}` : ""}</h1>
        {!editable && job.stage && <span className="text-xs rounded-full px-2 py-0.5 text-white" style={{ background: job.stage.color }}>{job.stage.name}</span>}
        {job.jobberUrl && <a href={job.jobberUrl} target="_blank" rel="noreferrer" className="ml-auto text-sm text-slate-500 hover:underline">Imported from Jobber</a>}
      </div>
      {job.jobberId && <JobberHistory jobId={job.id} showMoney={can(perms, "financials")} />}
      {editable && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3">
          <span className="text-sm text-slate-500">Stage</span>
          <JobStage jobId={job.id} stageId={job.stageId} showNext stages={stages.map((st) => ({ id: st.id, name: st.name, color: st.color,
            ask: st.key === "on_hold" ? "Why is this on hold? (waiting on HOA, materials, customer...)" : st.isLost ? "Why was this cancelled?" : undefined }))} />
        </div>
      )}
      <ChangeOrderBanner cos={job.changeOrders} pending={pendingCos} showPrices={showMoney} canTick={editable} back={`/jobs/${job.id}#change-orders`}
        newFor={coEditor && !job.serviceCall ? { customerId: job.customerId, jobId: job.id } : null} />
      {toOrder && (
        <section id="to-order" className="rounded-xl border border-amber-300 bg-amber-50 p-5 space-y-3 scroll-mt-20">
          <div>
            <h2 className="font-semibold text-amber-900">📦 Order these ahead of the install</h2>
            <p className="text-sm text-amber-800">This job sold with items that take a while to arrive, so it starts in To Order. Order them, then tap the button to move the job on.</p>
          </div>
          {toOrder.length ? (
            <ul className="space-y-2">{toOrder.map((g) => (
              <li key={g.label} className="rounded-lg bg-white border border-amber-200 px-3 py-2 text-sm">
                <p className="font-medium text-slate-900">{g.label}</p>
                <ul className="list-disc pl-5 text-slate-700">{g.items.map((it) => <li key={it}>{it}</li>)}</ul>
              </li>))}</ul>
          ) : <p className="text-sm text-amber-800">No matching items found on the quote any more. Check the quote, then move the job on.</p>}
          {editable && (
            <form action={itemsOrderedAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input name="note" placeholder="Note (optional): supplier, order #, ETA" className="grow min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" />
              <button className="w-full sm:w-auto rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white">✓ Items ordered</button>
            </form>
          )}
        </section>
      )}
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="bg-white rounded-xl border border-slate-200 p-5 grid gap-4 sm:grid-cols-2">
        <div className="text-sm space-y-1">
          <p className="text-xs text-slate-500">Customer</p>
          {seesClient ? (
            <Link href={`/customers/${job.customer.id}`} className="inline-flex items-center gap-1 py-1 font-semibold text-violet-700 hover:underline">
              {job.customer.displayName}<span aria-hidden className="text-violet-400">›</span>
            </Link>
          ) : <p className="font-medium text-slate-900">{job.customer.displayName}</p>}
          {addr && <p><Directions address={addr} className="text-left text-slate-600 hover:underline">{addr}</Directions></p>}
          <p className="text-slate-600">{[phone(job.customer.phone), job.customer.email].filter(Boolean).join(" · ")}</p>
          {editable && <AddressPicker kind="job" id={job.id} value={job.propertyId} label="Job address" className="pt-2"
            options={job.customer.properties.map((p) => ({ id: p.id, label: addressOption(p) }))} />}
        </div>
        <div className="text-sm space-y-1">
          {seesClient && <p><span className="text-slate-500">Sold by: </span>{soldBy ?? <span className="text-slate-400">Not set</span>}</p>}
          <p><span className="text-slate-500">Project manager: </span>{job.projectManager?.name ?? "Not set"}</p>
          <p><span className="text-slate-500">Start: </span>{date(job.startAt)} · <span className="text-slate-500">End: </span>{date(job.endAt)}</p>
          {job.quote && <p><span className="text-slate-500">Quote: </span><Link href={`/quotes/${job.quote.id}`} className="text-violet-700 hover:underline">#{job.quote.number} {job.quote.title}</Link></p>}
          {job.quote?.contract && <p><span className="text-slate-500">Contract: </span><Link href={`/contracts/${job.quote.contract.id}`} className="text-violet-700 hover:underline">#{job.quote.contract.number}</Link></p>}
        </div>
        {showMoney && job.jobberId && !live.length && (
          <p className="sm:col-span-2 text-xs text-slate-500">Imported from Jobber: Jobber&apos;s export doesn&apos;t link invoices to jobs, so this job&apos;s Jobber invoices are on the client page, and &quot;Left to bill&quot; only counts invoices made here.</p>
        )}
        {showMoney && (
          <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-100 pt-4 text-center">
            <div><p className="text-xs text-slate-500">Job value</p><p className="text-lg font-semibold tabular-nums">{usd(job.contractValue, 2)}</p></div>
            <div><p className="text-xs text-slate-500">Invoiced</p><p className="text-lg font-semibold tabular-nums">{usd(invoiced, 2)}</p></div>
            <div><p className="text-xs text-slate-500">Paid</p><p className="text-lg font-semibold tabular-nums text-green-700">{usd(paid, 2)}</p></div>
            <div><p className="text-xs text-slate-500">Left to bill</p><p className={`text-lg font-semibold tabular-nums ${toBill > 0 ? "text-amber-700" : "text-slate-400"}`}>{usd(toBill, 2)}</p></div>
          </div>
        )}
      </div>

      {cover && (cover.start || job.serviceCallsAbout.length > 0) && (
        <section id="warranty" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Warranty {cover.start && <span className="text-sm font-normal text-slate-500">from {shortDate(cover.start)}</span>}</h2>
            {can(perms, "warranty", "create") && <Link href={`/service/new?customer=${job.customerId}&job=${job.id}`} className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">+ Service call</Link>}
          </div>
          {cover.rows.length ? (
            <ul className="flex flex-wrap gap-1.5 text-xs">{cover.rows.map((r) => (
              <li key={r.key} className={`rounded-full px-2.5 py-1 ${r.covered ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>
                {r.label.replace(/ \(.*\)$/, "")}: {!cover.start ? r.length : r.endsAt ? `${r.covered ? "until" : "ended"} ${shortDate(r.endsAt)}` : "lifetime"}</li>))}</ul>
          ) : <p className="text-sm text-slate-500">No warranty products found on this job&apos;s quote. Pick the product when you open a service call.</p>}
          {job.serviceCallsAbout.length > 0 && (
            <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1 text-sm">{job.serviceCallsAbout.map((c) => (
              <li key={c.id} className="py-1.5"><Link href={`/service/${c.id}`} className="text-violet-700 hover:underline">Service #{c.number}</Link>
                <span className="text-slate-600"> · {c.issue.split("\n")[0]} · {c.status === "done" ? "Fixed" : c.status === "cancelled" ? "Cancelled" : "Open"} · {shortDate(c.createdAt)}</span></li>))}</ul>
          )}
        </section>
      )}

      <section id="checklist" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Checklist</h2>
        <JobChecklist jobId={job.id} mode={editable ? "office" : "view"} {...pm.checklist} />
        {job.changeOrders.length > 0 && (
          <ul className="space-y-2 border-t border-slate-100 pt-2">{job.changeOrders.map((co) => (
            <li key={co.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className={co.doneAt ? "text-slate-500 line-through" : "font-medium text-orange-900"}>📝 Change order #{co.number} work ({co.lines.length} item{co.lines.length === 1 ? "" : "s"})</span>
              <ChangeOrderTick co={co} back={`/jobs/${job.id}#checklist`} canTick={editable} />
            </li>))}</ul>
        )}
      </section>

      <details id="permits" open={permits.length > 0} className="bg-white rounded-xl border border-slate-200 px-5 py-3 space-y-2 scroll-mt-20">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">Permits &amp; approvals <span className="text-sm font-normal text-slate-400">{permits.length ? permits.filter((p) => p.status !== "approved").length || "" : "(rare, add only if needed)"}</span></summary>
        <JobPermits jobId={job.id} canEdit={editable} waitDays={PERMIT_WAIT_DAYS} permits={permits.map((p) => ({ id: p.id, kind: p.kind, name: p.name, status: p.status,
          submitted: ymd(p.submittedAt), approved: ymd(p.approvedAt), number: p.number, notes: p.notes, waitingDays: p.submittedAt ? daysSince(p.submittedAt) : null, files: p.files }))} />
      </details>

      <section id="customer-updates" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Customer updates {pendingUps.length > 0 && <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">{pendingUps.length} ready</span>}</h2>
        <CustomerUpdates jobId={job.id} canSend={editable} mode={upSettings.mode} channels={`by ${via}`}
          pending={pendingUps.map((p) => ({ kind: p.kind, label: UPDATE_KINDS[p.kind], body: p.body }))}
          sent={sentUps.map((u) => ({ id: u.id, label: UPDATE_KINDS[u.kind as keyof typeof UPDATE_KINDS] ?? u.kind, body: u.body, when: shortWhen(u.sentAt), channels: u.channels,
            by: senders.find((x) => x.id === u.sentById)?.name ?? null }))} />
        <p className="flex items-start gap-2 border-t border-slate-100 pt-2 text-sm text-slate-600">
          <span aria-hidden>⭐</span>
          <span>Google review (NiceJob): {job.reviewRequest ? reviewStatusLabel(job.reviewRequest).text
            : job.customer.reviewOptOut ? "switched off for this customer"
            : job.completedAt ? "none for this job" : "goes out when the job is completed"}
            {" "}<Link href={`/customers/${job.customer.id}#review`} className="text-violet-700 hover:underline">Change</Link></span>
        </p>
      </section>

      <section id="photos" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Photos <span className="text-sm font-normal text-slate-400">{pm.board.photos.length}</span></h2>
        <PhotoBoard photos={pm.board.photos} requirements={pm.board.requirements} customerId={pm.board.customerId} jobId={job.id} access={editable ? "manage" : "view"} tags={["site_survey", "before", "during", "after", "issue"]} defaultTag="during"
          later={afterPhotosDue ? [] : ["after"]} />
      </section>

      {pm.checkIns.length > 0 && (
        <section id="check-ins" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 scroll-mt-20">
          <h2 className="font-semibold text-slate-900">Past crew check-ins <span className="text-sm font-normal text-slate-400">{pm.checkIns.length}</span></h2>
          <CheckInList checkIns={pm.checkIns} photos={pm.photos} />
        </section>
      )}

      <section id="punch-list" className="bg-white rounded-xl border border-slate-200 p-5 space-y-2 scroll-mt-20">
        <h2 className="font-semibold text-slate-900">Punch list &amp; sign-off <span className="text-sm font-normal text-slate-400">{pm.punch.filter((i) => !i.done).length} open</span></h2>
        <PunchList jobId={job.id} items={pm.punch} signOffs={pm.signOffs} canEdit={editable} canDeleteAll={editable} customerName={job.customer.displayName} />
      </section>

      <JobBbqDesign jobId={job.id} quoteId={job.quoteId} />

      <JobWorkOrder jobId={job.id} quoteId={job.quoteId} changeOrders={job.changeOrders} jobberInstructions={job.jobberInstructions} fromJobber={!!job.jobberId} visitNotes={job.visits.filter((v) => v.instructions).map((v) => ({ id: v.id, when: v.startAt ? date(v.startAt) : (v.title ?? "Visit"), text: v.instructions! }))} />

      {can(perms, "purchasing") && <JobPurchaseOrders jobId={job.id} canEdit={can(perms, "purchasing", "edit")} showCost={canSeeCosts(perms)} stageKey={job.stage?.key ?? null} />}

      {canSeeBills(perms) && <JobBills jobId={job.id} canManage={canManageBills(perms)} />}
      {can(perms, "reports_profit") && canSeeCosts(perms) && <JobProfitCard jobId={job.id} canEdit={canEditProfit(perms)} />}

      {editable && (
        <details className="bg-white rounded-xl border border-slate-200 p-5 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-900">Edit project manager and dates</summary>
          <form action={updateJobAction} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="jobId" value={job.id} />
            <label className="text-xs text-slate-600">Project manager<select name="projectManagerId" defaultValue={job.projectManagerId ?? ""} className={input}>
              <option value="">Not set</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="text-xs text-slate-600">Start<input type="date" name="startAt" defaultValue={ymd(job.startAt)} className={input} /></label>
            <label className="text-xs text-slate-600">End<input type="date" name="endAt" defaultValue={ymd(job.endAt)} className={input} /></label>
            <button className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white">Save</button>
          </form>
        </details>
      )}

      {adj && (
        <section id="deductions" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 scroll-mt-20">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="font-semibold text-slate-900">Deductions <span className="text-sm font-normal text-slate-400">{adj.items.filter((a) => a.status === "open").length}</span></h2>
            <span className="text-sm text-slate-500">Off rep commission <b className="tabular-nums text-slate-900">{usd(adj.repTotal, 2)}</b></span>
            <span className="text-sm text-slate-500">Off sub pay <b className="tabular-nums text-slate-900">{usd(adj.subTotal, 2)}</b></span>
          </div>
          <p className="text-xs text-slate-500">Log anything that changes what the rep or the crew gets paid, like turf short on square feet, as it happens. It comes off their pay when commissions and sub invoices are settled.</p>
          {sp.adjok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{sp.adjok}</p>}
          {sp.adjerror && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{sp.adjerror}</p>}
          {adj.items.length > 0 && (
            <ul className="space-y-2 text-sm">{adj.items.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-start gap-3 rounded-lg border px-3 py-2 ${a.status === "void" ? "border-slate-200 bg-slate-50 text-slate-400 line-through" : "border-rose-100 bg-rose-50/50"}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{a.item ? `${a.item}${a.quantity ? `: short ${a.quantity} ${a.unit ?? ""}` : ""}${!a.quantity && !a.unit ? " (other)" : ""}` : a.reason}</p>
                  {a.item && <p className="whitespace-pre-wrap text-slate-700">{a.reason}</p>}
                  <p className="mt-0.5 text-xs text-slate-500">{CHARGE_TO[a.chargeTo as keyof typeof CHARGE_TO] ?? a.chargeTo}{a.chargedName ? ` · ${a.chargedName}` : ""} · logged by {a.byName ?? "System"} {date(a.createdAt)}</p>
                </div>
                <span className="font-semibold tabular-nums text-rose-800">−{usd(a.amount, 2)}</span>
                {editable && <form action={voidAdjustmentAction}><input type="hidden" name="id" value={a.id} />
                  <button className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 no-underline hover:border-rose-400">{a.status === "void" ? "Restore" : "Remove"}</button></form>}
              </li>))}</ul>
          )}
          {editable && <DeductionForm jobId={job.id} lines={adj.lines} rep={adj.rep} crews={adj.crews.length ? adj.crews : crews} />}
        </section>
      )}

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h2 className="font-semibold text-slate-900">Progress notes <span className="text-sm font-normal text-slate-400">{noteCount}</span></h2>
        {editable && (
          <NoteForm kind="job_note" jobId={job.id} who={`job #${job.number}`} placeholder="What happened on this project? e.g. Materials delivered, HOA approved, crew finished pavers" />
        )}
        {timeline.length ? (
          <ul className="space-y-2 text-sm">{timeline.map((a) => a.type === "job_note" ? (
            <li key={a.id} className="rounded-lg border border-amber-100 bg-amber-50/60 px-3 py-2">
              <p className="whitespace-pre-wrap text-slate-800">{a.body}</p>
              <p className="mt-1 text-xs text-slate-500">{a.user?.name ?? "System"} · {a.occurredAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</p>
            </li>
          ) : (
            <li key={a.id} className="px-3 text-xs text-slate-500">
              {a.occurredAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })} · {a.user?.name ?? "System"} · {a.body?.replace(/^Project #\d+: /, "Stage: ")}
            </li>
          ))}</ul>
        ) : <p className="text-sm text-slate-500">No notes yet.</p>}
      </section>

      <section id="visits" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-5 space-y-2">
        <h2 className="font-semibold text-slate-900">Visits <span className="text-sm font-normal text-slate-400">{job.visits.length}</span></h2>
        {job.visits.length ? (
          <ul className="text-sm divide-y divide-slate-100">{job.visits.map((v) => (
            <li key={v.id} className="py-2 flex flex-wrap justify-between gap-2">
              <span><b className="font-medium">{date(v.startAt)}</b>{!v.allDay && v.startAt && <span className="text-slate-500"> {time(v.startAt)}</span>} · {v.title ?? "Visit"}
                {v.instructions && <span className="block text-xs text-slate-500 whitespace-pre-wrap">{v.instructions}</span>}</span>
              <span className="flex items-center gap-2 text-slate-500">{v.assignments.map((a) => a.crewMember.name).join(", ") || "No crew"} · <span className="capitalize">{v.completedAt ? "completed" : v.status.replaceAll("_", " ")}</span>
                {editable && v.startAt && <form action={completeVisitAction}><input type="hidden" name="visitId" value={v.id} /><input type="hidden" name="done" value={v.completedAt ? "0" : "1"} />
                  <button className="rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-700 hover:border-violet-400">{v.completedAt ? "Reopen" : "Mark done"}</button></form>}
                {v.startAt && !v.completedAt && <Link href={`/production/calendar?view=week&day=${azYmd(v.startAt)}`} className="text-xs text-violet-700 hover:underline">Calendar</Link>}</span>
              {editable && !v.completedAt && (() => {
                const on = new Set(v.assignments.map((a) => a.crewMemberId));
                const hasCrew = crews.some((c) => on.has(c.id));
                return (
                  <details className="basis-full">
                    <summary className={`inline-flex cursor-pointer items-center rounded-md px-3 py-2 text-sm font-medium ${hasCrew ? "border border-slate-300 text-slate-700" : "bg-violet-700 text-white"}`}>{hasCrew ? "Change crew" : "+ Assign crew"}</summary>
                    <form action={setVisitCrewAction} className="mt-2 space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
                      <input type="hidden" name="visitId" value={v.id} />
                      {/* Keep anyone on the visit who isn't field crew (e.g. imported from Jobber) so saving doesn't drop them. */}
                      {v.assignments.filter((a) => !crews.some((c) => c.id === a.crewMemberId)).map((a) => <input key={a.crewMemberId} type="hidden" name="crewIds" value={a.crewMemberId} />)}
                      <p className="text-xs text-slate-600">Tick who&apos;s doing this visit. Same day and time; only the crew changes.</p>
                      <div className="flex flex-wrap gap-2">{crews.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-2 text-sm has-[:checked]:border-violet-500 has-[:checked]:bg-violet-100">
                          <input type="checkbox" name="crewIds" value={c.id} defaultChecked={on.has(c.id)} className="h-4 w-4 accent-violet-700" />{c.name}</label>))}
                        {!crews.length && <span className="text-xs text-slate-500">No field crew yet. Add them in Settings → Crews.</span>}</div>
                      <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save crew</button>
                    </form>
                  </details>);
              })()}
            </li>))}</ul>
        ) : <p className="text-sm text-slate-500">No visits scheduled yet.</p>}
        {editable && (
          <details className="rounded-lg border border-violet-200 bg-violet-50/40 px-4 py-3 text-sm" open={!job.visits.some((v) => !v.completedAt)}>
            <summary className="cursor-pointer font-medium text-violet-800">+ Schedule a visit</summary>
            <form action={scheduleVisitAction} className="mt-3 space-y-3">
              <input type="hidden" name="jobId" value={job.id} />
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs text-slate-600">Start day<input type="date" name="day" required className={input} /></label>
                <label className="text-xs text-slate-600">Start time<input type="time" name="time" defaultValue="07:00" className={input} /></label>
                <label className="text-xs text-slate-600">Days<input type="number" name="days" min={1} max={30} defaultValue={1} className={`${input} w-20`} /></label>
                <label className="text-xs text-slate-600">Finish time<input type="time" name="endTime" defaultValue="15:00" className={input} /></label>
              </div>
              <fieldset><legend className="text-xs text-slate-600 mb-1">Crew</legend>
                <div className="flex flex-wrap gap-2">{crews.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs has-[:checked]:border-violet-500 has-[:checked]:bg-violet-100">
                    <input type="checkbox" name="crewIds" value={c.id} className="accent-violet-700" />{c.name}</label>))}
                  {!crews.length && <span className="text-xs text-slate-500">No field crew yet. Add them in Settings → Crews.</span>}</div>
              </fieldset>
              <label className="block text-xs text-slate-600">Work order / notes for the crew<textarea name="instructions" rows={2} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
              <button className="rounded-md bg-violet-700 px-3 py-1.5 font-medium text-white">Book visit</button>
            </form>
          </details>
        )}
      </section>

      {showMoney && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Invoices <span className="text-sm font-normal text-slate-400">{job.invoices.length}</span></h2>
          {job.invoices.length ? (
            <table className="w-full text-sm"><tbody>{job.invoices.map((i) => (
              <tr key={i.id} className="border-t border-slate-100 first:border-0">
                <td className="py-1.5 pr-3"><Link href={`/invoices/${i.id}`} className="text-violet-700 hover:underline">#{i.number}</Link></td>
                <td className="py-1.5 pr-3">{i.subject}{i.kind !== "standard" && <span className="ml-2 text-xs text-slate-500">{INVOICE_KINDS[i.kind]}</span>}</td>
                <td className="py-1.5 pr-3">{openInJobber(i) ? <span className="text-xs rounded px-2 py-0.5 bg-slate-100 text-slate-600">Open in Jobber</span>
                  : <span className={`text-xs rounded px-2 py-0.5 ${STATUS_STYLE[i.status] ?? ""}`}>{INVOICE_STATUS[i.status] ?? i.status}</span>}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{usd(i.total, 2)}</td>
                <td className="py-1.5 text-right tabular-nums text-slate-500">{fromJobber(i) ? "Jobber" : `bal ${usd(i.balance, 2)}`}</td></tr>))}
            </tbody></table>
          ) : <p className="text-sm text-slate-500">No invoices yet.</p>}
          {can(perms, "financials", "create") && <NewInvoiceForm customerId={job.customerId} jobId={job.id} back={`/jobs/${job.id}`} suggested={toBill} defaultKind={live.length ? "progress" : "deposit"} />}
        </section>
      )}
      {(showMoney || editable) && <FinancingCard customerId={job.customerId} jobId={job.id} back={`/jobs/${job.id}`} ok={sp.finok} error={sp.finerror}
        canLink={can(perms, "financials", "create") || can(perms, "financials", "edit")} canInstall={can(perms, "financials", "edit") || editable} />}
      {canDeleteJob(session.user.role.key) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm">
          <span className="text-slate-500">Made by mistake or a duplicate?</span>
          <Link href={`/jobs/${job.id}/delete`} className="rounded-md border border-red-300 px-3 py-1.5 font-medium text-red-700 hover:bg-red-50">Delete this job</Link>
        </div>
      )}
    </div>
  );
}
