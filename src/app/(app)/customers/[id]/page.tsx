import Link from "next/link";
import JobberHistory from "@/components/jobber-history";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { can, canConfirmAppointments, canDeleteJob, canDeleteInvoice, canDeleteQuote, canVoidInvoice } from "@/lib/permissions";
import { InvoiceQuickDelete, QuoteQuickDelete } from "@/components/quick-delete";
import { usd, date, phone } from "@/lib/format";
import { FinancingCard } from "@/components/financing-card";
import { NewQuoteForm } from "@/components/new-quote-form";
import { NEW_QUOTE_HASH } from "@/lib/new-quote";
import { CustomerAppointments } from "@/components/customer-appointments";
import { DebriefList } from "@/components/debrief-list";
import { CheckinsCard, ModCallCards, QualifyingCard } from "@/components/lead-qualify-card";
import { TasksPanel } from "@/components/tasks-panel";
import { TextConversation } from "@/components/text-conversation";
import { canSendTexts, phoneChanged, textsAllowed } from "@/lib/customer-texts";
import { textTemplates as templatesFor } from "@/lib/text-templates";
import { storyForCustomer } from "@/lib/text-media";
import { customerTexts } from "../../texts/actions";
import { textingReady } from "@/lib/texting";
import { StandaloneInvoiceForm } from "@/components/standalone-invoice-form";
import { fromJobber, listStatus, owedHere } from "@/lib/invoices";
import { Directions } from "@/components/directions";
import { serviceState } from "@/lib/warranty";
import { RowList, shortDate, addressLine, type ListRow } from "@/components/simple-list";
import { QUOTE_STATUS, CONTRACT_STATUS, INVOICE_DOTS } from "@/lib/status-labels";
import { arcsiteReady } from "@/lib/arcsite";
import { SiteDrawingsCard } from "@/components/site-drawings-card";
import { createArcsiteProjectAction, pullArcsiteProjectAction } from "./arcsite-actions";
import { PhotoBoard } from "@/components/photos/photo-board";
import { customerPhotoAccess, customerPhotos, PHOTO_TAGS } from "@/lib/photos";
import { portalLink, revokePortal, sendPortalLink } from "@/lib/portal";
import { emailReady } from "@/lib/email";
import { CopyLink } from "@/components/copy-link";
import { reviewStatusLabel, sendReviewNow, setReviewOptOut } from "@/lib/reviews";
import { CO_STATUS } from "@/lib/change-orders";
import { canEditChangeOrders, canSeeChangeOrders } from "@/lib/change-order-access";
import { PhoneLabelList } from "@/components/phone-label-list";
import { NoteForm } from "@/components/offline/note-form";
import { PROPERTY_ORDER, fullAddress as addressOf } from "@/lib/properties";
import { canDeleteAppointment, leadSourceId } from "@/lib/leads";
import { saveAddressAction, deleteAddressAction } from "./address-actions";
import { archiveCustomerAction } from "./delete-actions";
import { canArchiveCustomer, canDeleteCustomer } from "@/lib/customer-delete";
import { ADDED_DIRECTLY } from "@/lib/customer-status";
import { canMergeCustomers, duplicatesOf, whyText } from "@/lib/customer-merge";
import { canChangeRep, listReps } from "@/lib/reps";
import { nextFollowUp, followUpLabel, FOLLOW_UP_ICON } from "@/lib/follow-ups";
import { taskWhen } from "@/lib/tasks";
import { pickableReps } from "@/lib/rep-pick";
import { CustomerRepPicker } from "@/components/customer-rep-picker";
import { CallButton } from "@/components/call-button";
import { DesktopHeader, Menu, InfoRow, linkCls, PropertiesCard, WorkOverview, BillingCard, PlusMenu, MoneyCard, TagsCard, LastCommunicationCard, NotesCard,
  WORK_KINDS, type WorkKind, type WorkRow } from "@/components/customer-desktop";

/** Fix a customer's name, phone or email. A new phone number also re-sorts their texts (see phoneChanged). */
async function updateContact(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  const before = await db.customer.findUnique({ where: { id }, select: { displayName: true, phone: true, phone2: true, phone2Label: true, email: true } });
  if (!before) return;
  const t = (k: string) => String(formData.get(k) ?? "").trim();
  const displayName = t("displayName") || before.displayName;
  const digits = t("phone").replace(/\D/g, "");
  const newPhone = digits ? (digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits) : null;
  const email = t("email").toLowerCase() || null;
  // Second number (spouse, work…): stored as 10 digits like the main one. Texts in the app stay on the main number.
  const d2 = t("phone2").replace(/\D/g, "");
  const phone2 = d2 ? (d2.length === 11 && d2.startsWith("1") ? d2.slice(1) : d2) : null;
  const phone2Label = phone2 ? t("phone2Label").slice(0, 40) || null : null;
  await db.customer.update({ where: { id }, data: { displayName, phone: newPhone, phone2, phone2Label, email } });
  const oldDigits = (before.phone ?? "").replace(/\D/g, "").slice(-10);
  if (oldDigits !== (newPhone ?? "").slice(-10)) await phoneChanged(id, newPhone);
  await audit(session.user.id, "customer", id, "update_contact", { before, after: { displayName, phone: newPhone, phone2, phone2Label, email } });
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}`);
}

/** Fill in a missing lead source (CFO review, 2026-12-04). Their deals with no source get it too. */
async function setLeadSourceAction(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  const sourceId = await leadSourceId(String(formData.get("source") ?? ""));
  if (sourceId) {
    await db.$transaction([
      db.customer.update({ where: { id }, data: { leadSourceId: sourceId } }),
      db.opportunity.updateMany({ where: { customerId: id, leadSourceId: null }, data: { leadSourceId: sourceId } }),
    ]);
    await audit(session.user.id, "customer", id, "set_lead_source", { sourceId });
  }
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}`);
}

/** Customer portal: text and/or email the customer a link that signs them in. */
async function sendPortalLinkAction(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  const by = String(formData.get("by"));
  const r = await sendPortalLink(id, by === "text" ? "text" : by === "email" ? "email" : "both", session.user.id);
  const msg = r.sent.length ? `Portal link sent by ${r.sent.join(" and ")}${r.missed.length ? ` (${r.missed.join(", ")})` : ""}.` : `Not sent: ${r.missed.join(", ")}.`;
  if (r.sent.length) await db.activity.create({ data: { type: r.sent.includes("text") ? "text" : "email", customerId: id, userId: session.user.id, body: `Customer portal link sent by ${r.sent.join(" and ")}` } });
  redirect(`/customers/${id}?tab=details&portal=${encodeURIComponent(msg)}#portal`);
}

/** Customer portal: every link and sign-in already out stops working (e.g. a shared phone or a wrong email). */
async function revokePortalAction(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  await revokePortal(id, session.user.id);
  redirect(`/customers/${id}?tab=details&portal=${encodeURIComponent("Signed out everywhere. Old portal links no longer work; send a new one when they need it.")}#portal`);
}

/** "Don't send review request" (e.g. after a bad experience), and switching it back on. */
async function reviewOptOutAction(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  await setReviewOptOut(id, formData.get("off") === "1", String(formData.get("note") ?? ""), session.user.id);
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}#review`);
}

/** "Send review request now": hands this customer to NiceJob today (e.g. a customer from before RyzeOS). */
async function reviewNowAction(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const id = String(formData.get("customerId"));
  await assertCustomer(session, id);
  let msg = "";
  try { await sendReviewNow(id, session.user.id); } catch (e) { msg = (e as Error).message; }
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}?${msg ? `reviewError=${encodeURIComponent(msg)}` : "reviewSent=1"}#review`);
}

/** A titled group of rows, styled like the list pages (grey heading above a white card). */
const Group = ({ id, title, count, action, children }: { id?: string; title: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-20">
    <div className="mb-1 flex items-end justify-between gap-2 px-1">
      <h2 className="text-sm font-semibold text-slate-500">{title}{count !== undefined && <span className="ml-1.5 font-normal text-slate-400">{count}</span>}</h2>
      {action}
    </div>
    {children}
  </section>
);

const ICON = {
  call: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  text: <path d="M4 5h16v11H8l-4 4z" />,
  email: <><path d="M3 6h18v12H3z" /><path d="m3 7 9 6 9-6" /></>,
  map: <><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
};
const Svg = ({ d }: { d: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
);

/** A white card that folds open and closed (for the less-used things on the Details tab). */
const Collapsible = ({ title, count, open, children }: { title: string; count: number; open?: boolean; children: React.ReactNode }) => (
  <details open={open} className="group rounded-xl border border-slate-200 bg-white">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold text-slate-900">
      {title}<span className="text-sm font-normal text-slate-400">{count}</span>
      <span className="ml-auto text-slate-400 transition-transform group-open:rotate-90" aria-hidden>›</span>
    </summary>
    <div className="border-t border-slate-100 px-4 py-3">{children}</div>
  </details>
);

/** How many rows a section shows before "Show all" (one extra row is shown rather than a "Show all" for just one). */
const FEW = 3;
const TABS = ["overview", "debrief", "texts", "notes", "photos", "details"] as const;
type Tab = (typeof TABS)[number];

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string; appt?: string; apptSaved?: string; apptDeleted?: string; booked?: string; apptError?: string; finok?: string; finerror?: string; deleted?: string; voided?: string; qderror?: string; error?: string; n?: string; tab?: string; edit?: string; new?: string; all?: string; work?: string; reviewSent?: string; reviewError?: string; portal?: string; drawing?: string; address?: string; addrError?: string; addrSaved?: string; qualified?: string; archived?: string; followup?: string; merged?: string }> }) {
  const session = await requireAccess("customers");
  const { perms } = session;
  const { id } = await params;
  await assertCustomer(session, id);
  const sp = await searchParams;
  const c = await db.customer.findUnique({
    where: { id },
    include: {
      properties: { orderBy: PROPERTY_ORDER, include: { _count: { select: { quotes: true, jobs: true, opportunities: true } } } }, leadSource: true, assignedTo: { select: { id: true, name: true } }, referredBy: { select: { id: true, displayName: true } },
      opportunities: { include: { stage: true, owner: true, event: { select: { id: true, name: true } }, eventWorker: { select: { name: true } }, eventWorker2: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      quotes: { orderBy: { number: "desc" } },
      jobs: { where: { serviceCall: { is: null } }, include: { stage: true, property: { select: { street1: true, city: true } } }, orderBy: { number: "desc" } },
      serviceCalls: { orderBy: { createdAt: "desc" }, include: { job: { select: { visits: { select: { startAt: true, completedAt: true } } } } } },
      contracts: { select: { id: true, quoteId: true, number: true, status: true, total: true, createdAt: true, sentAt: true, signedAt: true }, orderBy: { createdAt: "desc" } },
      invoices: { orderBy: { number: "desc" } },
      changeOrders: { orderBy: { number: "desc" }, select: { id: true, number: true, title: true, status: true, total: true, createdAt: true, sentAt: true, approvedAt: true,
        jobId: true, doneAt: true, job: { select: { number: true } } } },
      activities: { where: { type: { not: "note" } }, include: { user: true }, orderBy: { occurredAt: "desc" }, take: 50 },
    },
  });
  if (!c) notFound();
  // A duplicate that was merged: its old links land on the customer it went into.
  if (c.mergedIntoId) redirect(`/customers/${c.mergedIntoId}`);
  // Possible duplicates (same phone, email or name), Ron 2026-12-12.
  const canMerge = canMergeCustomers(session);
  const showTexts = textsAllowed(perms) && !!c.phone;
  const canEdit = can(perms, "customers", "edit");
  // Sales rep for the whole client (David 2026-12-09): assign one without booking an appointment.
  const mayAssignRep = canEdit && canChangeRep(session.user.role.key);
  // None of these need each other, so they're asked for together: one after another, each added its own wait (speed check 2026-12-23).
  const [dups, recordings, notes, [unreadTexts, texts], textTemplates, [photoAccess, photoCount], reviews, optOutBy, payments, lastText, lastAuto, leadSources, repOptions, addedDirectly] = await Promise.all([
    canMerge && !c.isTest ? duplicatesOf(c.id).catch(() => []) : [],
    db.callRecording.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20, include: { appointment: { select: { startAt: true } } } }),
    db.activity.findMany({ where: { customerId: c.id, type: "note" }, include: { user: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 100 }),
    // Texts with the customer (through GoHighLevel), with ready-made messages to start from. Count the unread ones first: loading the texts marks them read.
    (async () => {
      if (!showTexts) return [0, null] as const;
      const unread = await db.textMessage.count({ where: { customerId: c.id, direction: "in", readAt: null } });
      return [unread, await customerTexts(c.id)] as const;
    })(),
    showTexts ? templatesFor(c.id, c.displayName) : [],
    (async () => {
      const access = await customerPhotoAccess(session, c.id);
      return [access, access ? await db.jobPhoto.count({ where: { customerId: c.id, punchItemId: null, OR: [{ kind: "photo" }, { chunks: { gt: 0 } }] } }) : 0] as const;
    })(),
    db.reviewRequest.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 5, include: { job: { select: { number: true } } } }),
    c.reviewOptOutById ? db.user.findUnique({ where: { id: c.reviewOptOutById }, select: { name: true } }) : null,
    // Wide screens only: payments for the Billing card and the newest text/email for "Last communication".
    can(perms, "financials") && c.invoices.length
      ? db.payment.findMany({ where: { invoice: { customerId: c.id } }, orderBy: { receivedAt: "desc" }, take: 25, include: { invoice: { select: { id: true, number: true } } } }) : [],
    textsAllowed(perms) ? db.textMessage.findFirst({ where: { customerId: c.id }, orderBy: { sentAt: "desc" }, select: { body: true, direction: true, sentAt: true } }) : null,
    db.customerMessage.findFirst({ where: { customerId: c.id, channels: { not: "pending" } }, orderBy: { sentAt: "desc" }, select: { body: true, kind: true, channels: true, sentAt: true } }),
    canEdit && !c.leadSource ? db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" }, select: { name: true } }) : [],
    mayAssignRep ? listReps().then((r) => pickableReps(r, c.assignedToId).map((x) => ({ id: x.id, name: x.name, me: x.me }))) : [],
    // Put in with Add customer and no deal since: a customer, not a lead.
    !c.jobs.length && !c.opportunities.length ? db.activity.count({ where: { customerId: c.id, type: ADDED_DIRECTLY } }) : 0,
  ]);
  const lastAct = c.activities.find((a) => ["text", "email", "call", "contact_attempt", "quote_sent"].includes(a.type));
  // Jobber invoices are history (collected in Jobber), so they never add to what the customer owes here.
  const balance = c.invoices.filter((i) => !fromJobber(i)).reduce((s, i) => s + Number(i.balance), 0);
  const lifetime = c.invoices.filter((i) => i.status !== "void").reduce((s, i) => s + Number(i.paid), 0);
  const home = c.properties[0];
  const fullAddress = home ? addressOf(home)
    : [c.billingStreet1, c.billingCity, c.billingState, c.billingZip].filter(Boolean).join(", ");
  // Same meaning as the Customers list chips: a job in progress = Active, only finished jobs = Past, no job = Lead.
  const openJob = c.jobs.some((j) => j.stage && !j.stage.isWon && !j.stage.isLost);
  const badge = c.archived ? { label: "Archived", cls: "bg-slate-200 text-slate-600" } : openJob ? { label: "Active", cls: "bg-green-100 text-green-800" }
    : c.jobs.length ? { label: "Past customer", cls: "bg-violet-100 text-violet-800" } : addedDirectly ? { label: "Customer", cls: "bg-violet-100 text-violet-800" } : { label: "Lead", cls: "bg-sky-100 text-sky-800" };
  const mayArchive = canArchiveCustomer(session.user.role.key, perms), mayDelete = canDeleteCustomer(session.user.role.key);
  const repPicker = (compact?: boolean) => mayAssignRep
    ? <CustomerRepPicker customerId={c.id} current={c.assignedTo ? { id: c.assignedTo.id, name: c.assignedTo.name } : null} reps={repOptions} compact={compact} /> : null;
  const sourcePicker = (
    <form action={setLeadSourceAction} className="flex items-center gap-1.5">
                  <input type="hidden" name="customerId" value={c.id} />
                  <select name="source" required defaultValue="" className="min-w-0 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-sm text-slate-800">
                    <option value="" disabled>Not set: pick one</option>{leadSources.map((x) => <option key={x.name}>{x.name}</option>)}</select>
                  <button className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700">Save</button>
                </form>);
  const tile = "flex flex-col items-center gap-1 rounded-xl bg-slate-100 py-3 text-sm font-medium text-slate-700 hover:bg-slate-200 active:bg-slate-200";
  const off = "flex flex-col items-center gap-1 rounded-xl bg-slate-50 py-3 text-sm font-medium text-slate-300";

  // Jobber titles often start with the customer's name ("Barbara Sword - Drawing 1"); on their own page that's just noise.
  const bare = (t: string | null | undefined) => t?.replace(new RegExp(`^${c.displayName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[-–:]\\s*`, "i"), "") || null;
  // Quick delete on each quote and invoice row (David, 2026-12-04): same rules as the quote and invoice pages.
  const back = `/customers/${c.id}`;
  const quoteTrash = (q: (typeof c.quotes)[number]) => {
    if (!can(perms, "quotes", "edit") || !canDeleteQuote(perms, q)) return null;
    const k = c.contracts.find((x) => x.quoteId === q.id && x.status !== "void");
    const j = c.jobs.find((x) => x.quoteId === q.id && x.stage && !x.stage.isLost);
    return <QuoteQuickDelete q={q} back={back} contract={k} job={j} />;
  };
  const mayVoidInv = canVoidInvoice(perms), mayDeleteInv = canDeleteInvoice(session.user.role.key);
  const invoiceTrash = (i: (typeof c.invoices)[number]) =>
    <InvoiceQuickDelete inv={{ id: i.id, number: i.number, status: i.status, paid: Number(i.paid) }} back={back} mayVoid={mayVoidInv} mayDelete={mayDeleteInv} />;
  const quoteRows: ListRow[] = c.quotes.map((q) => { const [label, dot] = QUOTE_STATUS[q.status] ?? [q.status, "gray"];
    return { id: q.id, href: `/quotes/${q.id}`, name: bare(q.title) ?? "Untitled quote", sub: [shortDate(q.sentAt ?? q.createdAt), `#${q.number}`], status: { label, dot }, right: usd(q.total),
      flag: q.discountStatus === "pending" ? "Discount approval" : null, action: quoteTrash(q) }; });
  const contractRows: ListRow[] = c.contracts.map((k) => { const [label, dot] = CONTRACT_STATUS[k.status] ?? [k.status, "gray"];
    return { id: k.id, href: can(perms, "contracts") ? `/contracts/${k.id}` : undefined, name: `Contract #${k.number}`, sub: [shortDate(k.signedAt ?? k.sentAt ?? k.createdAt)], status: { label, dot }, right: usd(k.total) }; });
  const jobRows: ListRow[] = c.jobs.map((j) => ({ id: j.id, href: can(perms, "production") ? `/jobs/${j.id}` : undefined, name: bare(j.title) ?? `Job #${j.number}`,
    sub: [j.startAt ? `Starts ${shortDate(j.startAt)}` : shortDate(j.createdAt), addressLine(j.property)], right: usd(j.contractValue),
    status: j.stage ? { label: j.stage.name, dot: j.stage.color as `#${string}` } : null }));
  const serviceRows: ListRow[] = c.serviceCalls.map((x) => { const st = serviceState(x);
    return { id: x.id, href: can(perms, "warranty") ? `/service/${x.id}` : undefined, name: x.issue.split("\n")[0], sub: [`Service #${x.number}`, shortDate(x.createdAt)],
      status: { label: st.label, dot: st.dot }, flag: x.status === "open" && x.coverage === "billable" ? "Billable" : null }; });
  const invoiceRows: ListRow[] = c.invoices.map((i) => { const open = owedHere(i);
    return { id: i.id, href: `/invoices/${i.id}`, name: bare(i.subject) ?? `Invoice #${i.number}`, sub: [open && i.dueAt ? `Due ${shortDate(i.dueAt)}` : shortDate(i.issuedAt ?? i.createdAt), `#${i.number}`],
      status: listStatus(i, INVOICE_DOTS), right: open ? `${usd(i.balance, 2)} due` : usd(i.total, 2), action: invoiceTrash(i) }; });
  const seeCos = canSeeChangeOrders(perms), canCo = canEditChangeOrders(perms);
  const changeOrders = seeCos ? c.changeOrders : [];
  const coRows: ListRow[] = changeOrders.map((k) => { const [label, dot] = CO_STATUS[k.status] ?? [k.status, "gray"];
    return { id: k.id, href: `/change-orders/${k.id}`, name: `#${k.number} ${bare(k.title) ?? "Change order"}`, sub: [k.job ? `Job #${k.job.number}` : null, shortDate(k.approvedAt ?? k.sentAt ?? k.createdAt)],
      status: { label, dot }, right: usd(k.total), flag: !k.jobId && k.status !== "void" ? "No job linked" : k.status === "approved" && !k.doneAt ? "Work not done" : null }; });
  // The exact ad/campaign each deal came from (newest first), shown next to the lead source (David 2026-12-07).
  const campaigns = [...new Set(c.opportunities.map((o) => o.campaign?.trim()).filter((x): x is string => !!x))];
  // Brand ambassador(s) who set the lead at an event; two who teamed up split the bonus (David 2026-12-09).
  const setAt = c.opportunities.find((o) => o.eventWorker || o.eventWorker2);
  const ambassadorNames = setAt ? [setAt.eventWorker?.name, setAt.eventWorker2?.name].filter((n): n is string => !!n) : [];
  const ambassadorLine = ambassadorNames.join(" & ");
  const dealRows: ListRow[] = c.opportunities.map((o) => ({ id: o.id, name: o.title,
    sub: [shortDate(o.createdAt), o.owner?.name], status: { label: o.stage.name, dot: o.stage.color as `#${string}` }, right: Number(o.value) ? usd(o.value) : null }));

  // Wide screens: everything in one "Work overview" table (like Jobber), newest first.
  const t = (d?: Date | null) => (d ? new Date(d).getTime() : 0);
  const workRows: WorkRow[] = [
    ...c.quotes.map((q, i): WorkRow => ({ id: q.id, kind: "quote", href: quoteRows[i].href, title: `Quote #${q.number}`, sub: bare(q.title),
      dateLabel: q.sentAt ? "Sent" : "Created", date: shortDate(q.sentAt ?? q.createdAt), sort: t(q.sentAt ?? q.createdAt), status: quoteRows[i].status ?? null, amount: [usd(q.total, 2)], flag: quoteRows[i].flag, action: quoteRows[i].action })),
    ...c.contracts.map((k, i): WorkRow => ({ id: k.id, kind: "contract", href: contractRows[i].href, title: `Contract #${k.number}`, sub: null,
      dateLabel: k.signedAt ? "Signed" : k.sentAt ? "Sent" : "Created", date: shortDate(k.signedAt ?? k.sentAt ?? k.createdAt), sort: t(k.signedAt ?? k.sentAt ?? k.createdAt), status: contractRows[i].status ?? null, amount: [usd(k.total, 2)] })),
    ...c.jobs.map((j, i): WorkRow => ({ id: j.id, kind: "job", href: jobRows[i].href, title: `Job #${j.number}`, sub: bare(j.title),
      dateLabel: j.startAt ? "Scheduled for" : "Created", date: shortDate(j.startAt ?? j.createdAt), sort: t(j.createdAt), status: jobRows[i].status ?? null, amount: [usd(j.contractValue, 2)] })),
    ...(can(perms, "financials") ? c.invoices.map((inv, i): WorkRow => { const open = owedHere(inv);
      return { id: inv.id, kind: "invoice", href: invoiceRows[i].href, title: `Invoice #${inv.number}`, sub: bare(inv.subject),
        dateLabel: open && inv.dueAt ? "Due on" : inv.issuedAt ? "Issued" : "Created", date: shortDate(open && inv.dueAt ? inv.dueAt : inv.issuedAt ?? inv.createdAt), sort: t(inv.issuedAt ?? inv.createdAt),
        status: invoiceRows[i].status ?? null, amount: open ? [`Total ${usd(inv.total, 2)}`, `Balance ${usd(inv.balance, 2)}`] : [usd(inv.total, 2)], action: invoiceRows[i].action }; }) : []),
    ...changeOrders.map((k, i): WorkRow => ({ id: k.id, kind: "change", href: coRows[i].href, title: `Change order #${k.number}`, sub: [bare(k.title), k.job ? `Job #${k.job.number}` : null].filter(Boolean).join(" · ") || null,
      dateLabel: k.approvedAt ? "Signed" : k.sentAt ? "Sent" : "Created", date: shortDate(k.approvedAt ?? k.sentAt ?? k.createdAt), sort: t(k.approvedAt ?? k.sentAt ?? k.createdAt),
      status: coRows[i].status ?? null, amount: [usd(k.total, 2)], flag: coRows[i].flag })),
    ...c.serviceCalls.map((x, i): WorkRow => ({ id: x.id, kind: "service", href: serviceRows[i].href, title: `Service #${x.number}`, sub: x.issue.split("\n")[0],
      dateLabel: "Opened", date: shortDate(x.createdAt), sort: t(x.createdAt), status: serviceRows[i].status ?? null, amount: [], flag: serviceRows[i].flag })),
  ].sort((a, b) => b.sort - a.sort);
  const workFilter = WORK_KINDS.some((k) => k.kind === sp.work) ? sp.work as WorkKind : null;
  const lastComm = [
    lastText && { at: lastText.sentAt, what: lastText.direction === "in" ? "Text from customer" : "Text", body: lastText.body || "(picture)", href: texts ? "texts" : null },
    lastAuto && { at: lastAuto.sentAt, what: `Automatic ${lastAuto.channels}`, body: lastAuto.body, href: "details" },
    lastAct && { at: lastAct.occurredAt, what: `${lastAct.type.replaceAll("_", " ")}${lastAct.user ? ` by ${lastAct.user.name}` : ""}`, body: lastAct.body, href: "details" },
  ].filter((x) => !!x).sort((a, b) => t(b.at) - t(a.at))[0] ?? null;
  const stamp = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" });

  // The page is split into tabs so the first screen is just who they are and what's going on.
  // Financing messages come back to the Details tab, where the GoodLeap card lives.
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab as Tab
    : sp.finok || sp.finerror ? "details" : "overview";
  /** The sales rep's debriefs have their own tab (David 2026-12-22: "so its quick to find"). */
  const debriefAccess = can(perms, "leads") || can(perms, "scheduling");
  if (tab === "debrief" && !debriefAccess) redirect(`/customers/${c.id}`);
  if (tab === "texts" && !texts) redirect(`/customers/${c.id}`);
  if (tab === "photos" && !photoAccess) redirect(`/customers/${c.id}`);
  const photoData = tab === "photos" ? await customerPhotos(session, c.id) : null;
  const base = `/customers/${c.id}`;
  // Book a sales visit right from the customer (an old customer wanting more work, Ron 2026-12-08). Same form as the Calendar's +.
  const bookHref = can(perms, "scheduling", "create") && !c.archived ? `/schedule/new?type=appointment&customer=${c.id}&from=customer` : null;
  // Schedule a follow-up call, text or visit (David 2026-12-09). Anyone with the Calendar; reps only reach their own clients anyway.
  const followHref = can(perms, "scheduling") && !c.archived ? `/schedule/new?type=followup&customer=${c.id}&from=customer` : null;
  const followUp = followHref ? await nextFollowUp(session, c.id) : null;
  const tabHref = (t: Tab) => (t === "overview" ? base : `${base}?tab=${t}`);
  const editing = canEdit && sp.edit === "1";
  // ?address=<id> fixes one address, ?address=new adds another (a second property, a rental, a parent's house…).
  const addrEdit = canEdit && sp.address ? (sp.address === "new" ? "new" : c.properties.find((p) => p.id === sp.address) ?? null) : null;
  const canQuote = can(perms, "quotes", "create");
  const canDesign = can(perms, "quotes", "edit");
  const canService = can(perms, "warranty", "create");
  const canInvoice = can(perms, "financials", "create");
  const newLink = (what: string) => <Link href={sp.new === what ? base : `${base}?new=${what}#${what}s`} scroll={false} className="text-sm font-medium text-violet-700">{sp.new === what ? "Cancel" : "＋ New"}</Link>;
  /** The first few rows of a section, with "Show all" for the rest. */
  const few = (key: string, rows: ListRow[], icon: Parameters<typeof RowList>[0]["icon"]) => (
    <>
      <RowList rows={sp.all === key || rows.length <= FEW + 1 ? rows : rows.slice(0, FEW)} icon={icon} />
      {rows.length > FEW + 1 && (
        <Link href={sp.all === key ? `${base}#${key}` : `${base}?all=${key}#${key}`} scroll={false} className="mt-1 block px-1 py-1 text-sm font-medium text-violet-700">
          {sp.all === key ? "Show fewer" : `Show all ${rows.length}`}</Link>)}
    </>
  );
  const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
  const counts: Record<Tab, number | null> = { overview: null, debrief: null, texts: unreadTexts || null, notes: notes.length || null, photos: photoCount || null, details: null };
  const labels: Record<Tab, string> = { overview: "Overview", debrief: "Debrief", texts: "Texts", notes: "Notes", photos: "Photos", details: "Details" };
  const wideLabels: Record<Tab, string> = { overview: "Client information", debrief: "Debrief", texts: "Communication", notes: "Notes", photos: "Files and media", details: "More details" };
  const shownTabs = TABS.filter((t) => (t !== "texts" || texts) && (t !== "photos" || photoAccess) && (t !== "debrief" || debriefAccess));

  const reviewLine = c.reviewOptOut ? "Switched off" : reviews[0] ? reviewStatusLabel(reviews[0]).text : c.jobs.length ? "Not sent yet" : null;
  const createItems = [
    !!bookHref && { label: "Sales appointment", href: bookHref },
    !!followHref && { label: "Follow-up", href: followHref },
    canQuote && { label: "Quote", href: `${base}${NEW_QUOTE_HASH}` },
    canQuote && { label: "Site drawing", href: `/drawings/new?customer=${c.id}` },
    // Opening these makes a new design draft for this client, so plain links (no prefetch).
    canDesign && { label: "3D pergola", href: `/design/start?kind=pergola&customer=${c.id}`, plain: true },
    canDesign && { label: "BBQ island or fire pit", href: `/design/start?kind=bbq&customer=${c.id}`, plain: true },
    canInvoice && can(perms, "financials") && { label: "Invoice", href: `${base}?new=invoice#work` },
    canCo && c.jobs.length > 0 && { label: "Change order", href: `/change-orders/new?customer=${c.id}` },
    canService && c.jobs.length > 0 && { label: "Service call", href: `/service/new?customer=${c.id}` },
    canEdit && { label: "Note", href: `${base}#notes` },
  ];

  return (
    <div className="mx-auto max-w-3xl xl:grid xl:max-w-[1440px] xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start xl:gap-6">
    <div className="min-w-0 space-y-4 xl:space-y-6">
      {sp.added && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{c.displayName} is added. They&apos;re a customer, not a lead.</p>}
      {sp.deleted === "quote" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">Quote{sp.n ? ` #${sp.n}` : ""} deleted.</p>}
      {sp.voided === "invoice" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">Invoice{sp.n ? ` #${sp.n}` : ""} voided. It stays on record but no longer counts anywhere. You can undo it from the invoice.</p>}
      {sp.archived === "1" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{c.displayName} is archived. They&apos;re hidden from the customer list, and everything is kept.</p>}
      {sp.archived === "0" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{c.displayName} is back in the customer list.</p>}
      {c.archived && sp.archived !== "1" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <span className="min-w-0 flex-1"><b>Archived.</b> Hidden from the customer list. Everything is kept.</span>
          {mayArchive && <form action={archiveCustomerAction}><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="archive" value="0" />
            <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-800">Unarchive</button></form>}
        </div>
      )}
      {sp.qderror && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{sp.qderror}</p>}
      {sp.merged && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">Merged {sp.merged}. Everything from the duplicate is on this customer now.</p>}
      {dups.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="min-w-0 flex-1">⚠ <b>Possible duplicate:</b> {dups[0].displayName} ({whyText(dups[0].why)}){dups.length > 1 ? ` and ${dups.length - 1} more` : ""}</span>
          <Link href={dups.length > 1 ? `/merge?a=${c.id}` : `/merge?a=${c.id}&b=${dups[0].id}`} className="rounded-lg bg-violet-700 px-3 py-2 font-medium text-white">{dups.length > 1 ? "Review" : "Compare and merge"}</Link>
        </div>
      )}
      {sp.deleted === "job" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">Job{sp.n ? ` #${sp.n}` : ""} deleted. A copy of it is kept in the history.</p>}
      {sp.deleted === "invoice" && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">Invoice{sp.n ? ` #${sp.n}` : ""} deleted. A copy of it is kept in the history.</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:p-7">
        {editing ? (
          <form action={updateContact} className="space-y-2">
            <input type="hidden" name="customerId" value={c.id} />
            <h1 className="text-lg font-semibold text-slate-900">Edit contact</h1>
            <label className="block text-sm text-slate-600">Name<input name="displayName" defaultValue={c.displayName} className={`mt-1 ${input}`} /></label>
            <label className="block text-sm text-slate-600">Phone<input name="phone" type="tel" defaultValue={c.phone ?? ""} className={`mt-1 ${input}`} /></label>
            <div id="phone2" className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
              <label className="block min-w-0 text-sm text-slate-600">2nd phone <span className="text-slate-400">(optional)</span><input name="phone2" type="tel" defaultValue={c.phone2 ?? ""} className={`mt-1 ${input}`} /></label>
              <label className="block min-w-0 text-sm text-slate-600">Whose number?<input name="phone2Label" list="phone2-labels" defaultValue={c.phone2Label ?? ""} placeholder="Spouse, Work…" className={`mt-1 ${input}`} /></label>
              <PhoneLabelList />
            </div>
            <label className="block text-sm text-slate-600">Email<input name="email" type="email" defaultValue={c.email ?? ""} className={`mt-1 ${input}`} /></label>
            <p className="text-xs text-slate-500">Changing the main phone moves texts from the old number off this customer (to Unknown numbers, or to whoever has that number).</p>
            <div id="addresses" className="scroll-mt-24 pt-2">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600">Addresses</p>
                <Link href={`${base}?address=new#address-form`} className="rounded-lg px-2 py-1 text-sm font-medium text-violet-700 hover:bg-violet-50">＋ Add address</Link>
              </div>
              {sp.addrSaved && <p className="mt-1 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{sp.addrSaved === "removed" ? "Address removed." : "Address saved."}</p>}
              {c.properties.length ? (
                <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">{c.properties.map((p) => (
                  <li key={p.id}><Link href={`${base}?address=${p.id}#address-form`} className="flex items-center gap-3 px-3 py-3 hover:bg-slate-50 active:bg-slate-100">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-900">{p.street1 || p.city || "No street yet"}</span>
                      <span className="block truncate text-xs text-slate-500">{[p.name, [p.city, p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span></span>
                    {p.isBilling && <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">Main</span>}
                    <span className="shrink-0 text-sm font-medium text-violet-700">Edit</span>
                  </Link></li>))}
                </ul>) : <p className="mt-1 text-sm text-slate-500">No address yet. Tap Add address.</p>}
            </div>
            <div className="flex gap-2 pt-1">
              <button className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white">Save</button>
              <Link href={base} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</Link>
            </div>
          </form>
        ) : addrEdit ? (() => {
          const p = addrEdit === "new" ? null : addrEdit;
          const used = p ? p._count.quotes + p._count.jobs + p._count.opportunities : 0;
          const onlyOne = c.properties.length === 0 || (!!p && c.properties.length === 1);
          return (
            <div id="address-form" className="space-y-3">
              <h1 className="text-lg font-semibold text-slate-900">{p ? "Edit address" : "Add an address"}</h1>
              {sp.addrError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{sp.addrError}</p>}
              <form action={saveAddressAction} className="space-y-2">
                <input type="hidden" name="customerId" value={c.id} />
                {p && <input type="hidden" name="propertyId" value={p.id} />}
                <label className="block text-sm text-slate-600">Street<input name="street1" defaultValue={p?.street1 ?? ""} autoComplete="address-line1" className={`mt-1 ${input}`} autoFocus /></label>
                <label className="block text-sm text-slate-600">Apt, suite, unit <span className="text-slate-400">(optional)</span><input name="street2" defaultValue={p?.street2 ?? ""} autoComplete="address-line2" className={`mt-1 ${input}`} /></label>
                <div className="grid grid-cols-[1fr_4.5rem_6.5rem] gap-2">
                  <label className="block min-w-0 text-sm text-slate-600">City<input name="city" defaultValue={p?.city ?? ""} autoComplete="address-level2" className={`mt-1 ${input}`} /></label>
                  <label className="block text-sm text-slate-600">State<input name="state" defaultValue={p?.state ?? "AZ"} maxLength={2} autoComplete="address-level1" className={`mt-1 ${input} uppercase`} /></label>
                  <label className="block text-sm text-slate-600">ZIP<input name="zip" defaultValue={p?.zip ?? ""} inputMode="numeric" autoComplete="postal-code" className={`mt-1 ${input}`} /></label>
                </div>
                <label className="block text-sm text-slate-600">Nickname <span className="text-slate-400">(optional, e.g. Rental, Mom&apos;s house)</span><input name="name" defaultValue={p?.name ?? ""} className={`mt-1 ${input}`} /></label>
                {onlyOne ? <p className="text-xs text-slate-500">This is their main address.</p>
                  : p?.isBilling ? <p className="text-xs text-slate-500">This is their main address. To change that, edit another address and tick &ldquo;Main address&rdquo; there.</p>
                  : <label className="flex items-center gap-2 py-1 text-sm text-slate-700"><input type="checkbox" name="main" value="1" className="h-5 w-5 rounded border-slate-300" />
                      <span>Main address <span className="text-slate-400">(billing, and where new quotes start)</span></span></label>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white">Save address</button>
                  <Link href={`${base}?edit=1#addresses`} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</Link>
                </div>
              </form>
              {p && (used ? <p className="text-xs text-slate-500">Used on {[p._count.opportunities && `${p._count.opportunities} deal${p._count.opportunities === 1 ? "" : "s"}`,
                  p._count.quotes && `${p._count.quotes} quote${p._count.quotes === 1 ? "" : "s"}`, p._count.jobs && `${p._count.jobs} job${p._count.jobs === 1 ? "" : "s"}`].filter(Boolean).join(", ")}. Fixing it here fixes it on those too.</p>
                : (
                <details className="confirm-pop">
                  <summary className="inline-block cursor-pointer rounded-lg px-1 py-1 text-sm font-medium text-red-700">Remove this address</summary>
                  <form action={deleteAddressAction} className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                    <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="propertyId" value={p.id} />
                    <p className="font-semibold text-slate-900">Remove this address?</p>
                    <p className="text-sm text-slate-600">{addressOf(p) || "This address"} comes off {c.displayName}&apos;s profile.</p>
                    <button className="w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white">Remove</button>
                  </form>
                </details>))}
            </div>
          );
        })() : (<>
          <DesktopHeader name={c.displayName} editHref={canEdit ? `${base}?edit=1` : undefined} bookHref={bookHref} followHref={followHref}
            badges={<>
              <span className={`rounded-full px-3 py-1 font-semibold ${badge.cls}`}>{badge.label}</span>
              {c.reviewOptOut && <Link href={`${base}#review`} className="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800">No review request</Link>}
            </>}
            actions={{ email: c.email, textHref: showTexts ? tabHref("texts") : null, unread: unreadTexts, phone: c.phone, customerId: c.id }}
            more={[
              canEdit && { label: "Edit contact and addresses", href: `${base}?edit=1` },
              canEdit && { label: "Add an address", href: `${base}?address=new#address-form` },
              canEdit && !c.phone2 && { label: "Add a 2nd phone", href: `${base}?edit=1#phone2` },
              !!fullAddress && { label: "Directions (Google Maps)", href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fullAddress)}`, external: true },
              { label: "Sales pipeline and more", href: tabHref("details") },
              canEdit && { label: "Customer portal", href: `${tabHref("details")}#portal` },
              photoAccess && { label: "Photos", href: tabHref("photos") },
              mayArchive && { label: c.archived ? "Unarchive customer" : "Archive customer", href: `${tabHref("details")}#manage` },
              canMerge && { label: "Merge with a duplicate", href: `/merge?a=${c.id}` },
              mayDelete && { label: "Delete customer", href: `${base}/delete` },
            ]}
            create={createItems}
            left={<>
              <InfoRow label="Main phone">{c.phone ? <a href={`tel:${c.phone}`} className={linkCls}>{phone(c.phone)}</a> : <span className="text-slate-400">None</span>}</InfoRow>
              {c.phone2 && <InfoRow label={c.phone2Label ? `2nd phone (${c.phone2Label})` : "2nd phone"}>
                <a href={`tel:${c.phone2}`} className={linkCls}>{phone(c.phone2)}</a>
                <a href={`sms:${c.phone2}`} className="ml-3 text-sm font-medium text-violet-700 hover:underline">Text</a></InfoRow>}
              <InfoRow label="Main email">{c.email ? <a href={`mailto:${c.email}`} className={linkCls}>{c.email}</a> : <span className="text-slate-400">None</span>}</InfoRow>
              {fullAddress && <InfoRow label={c.properties.length > 1 ? "Main address" : "Address"}><Directions address={fullAddress} className={`${linkCls} text-left`}>{fullAddress}</Directions></InfoRow>}
            </>}
            right={<>
              <InfoRow label="Lead source">{c.leadSource?.name ?? (canEdit ? sourcePicker : <span className="text-slate-400">Not set</span>)}</InfoRow>
              {campaigns.length > 0 && <InfoRow label={campaigns.length > 1 ? "Campaigns / ads" : "Campaign / ad"}>{campaigns.join(", ")}</InfoRow>}
              {ambassadorLine && <InfoRow label={setAt?.eventWorker && setAt?.eventWorker2 ? "Brand ambassadors" : "Brand ambassador"}>{ambassadorLine}{setAt?.event && <span className="text-slate-500"> · {setAt.event.name}</span>}</InfoRow>}
              {(c.assignedTo || mayAssignRep) && <InfoRow label="Sales rep"><span className="flex flex-wrap items-center gap-2">{c.assignedTo ? c.assignedTo.name : <span className="text-slate-400">None</span>}{repPicker(true)}</span></InfoRow>}
              {c.referredBy && <InfoRow label="Referred by"><Link href={`/customers/${c.referredBy.id}`} className={linkCls}>{c.referredBy.displayName}</Link></InfoRow>}
              {reviewLine && <InfoRow label="Google review"><Link href={`${base}#review`} className="hover:underline">{reviewLine}</Link></InfoRow>}
              {canEdit && <InfoRow label="Customer portal"><Link href={`${tabHref("details")}#portal`} className="hover:underline">{c.portalSeenAt ? `Last opened ${date(c.portalSeenAt)}` : "Not opened yet"}</Link></InfoRow>}
              <InfoRow label="Customer since">{date(c.createdAt)}</InfoRow>
            </>}
          />
          <div className="xl:hidden">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 text-2xl font-bold leading-tight text-slate-900">{c.displayName}</h1>
            <div className="-mr-1 flex shrink-0 items-center gap-1">
              {canEdit && <Link href={`${base}?edit=1`} className="shrink-0 rounded-lg px-2 py-1 text-sm font-medium text-violet-700 hover:bg-violet-50">Edit</Link>}
              <Menu label="Create" items={createItems} button={<span className="flex h-9 items-center gap-1 rounded-lg bg-violet-700 px-3 text-sm font-semibold text-white active:bg-violet-800">＋ Create</span>} />
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
            <span className={`rounded-full px-2.5 py-0.5 font-semibold ${badge.cls}`}>{badge.label}</span>
            {c.reviewOptOut && <Link href={`${base}#review`} className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">No review request</Link>}
            {c.leadSource && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">{c.leadSource.name}</span>}
            {campaigns.map((t) => <span key={`ad-${t}`} className="rounded-full bg-violet-100 px-2.5 py-0.5 text-violet-800">{t}</span>)}
            {ambassadorLine && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900" title="Brand ambassador who set it">Set by {ambassadorLine}</span>}
            {c.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600">{t}</span>)}
          </div>
          {!c.leadSource && canEdit && <div className="mt-2 text-sm"><span className="mr-1.5 text-slate-500">Lead source:</span><span className="inline-block align-middle">{sourcePicker}</span></div>}
          <div className="mt-3 space-y-0.5 text-sm text-slate-600">
            {fullAddress && <p>{fullAddress}{c.properties.length > 1 && <Link href={`${tabHref("details")}#properties`} className="ml-1.5 font-medium text-violet-700">+{c.properties.length - 1} more</Link>}</p>}
            {(c.phone || c.email) && <p className="truncate">{[phone(c.phone), c.email].filter(Boolean).join(" · ")}</p>}
          </div>
          {(c.assignedTo || mayAssignRep) && (
            <div className="mt-3 flex items-center gap-2 text-sm">
              <span className="text-slate-500">Sales rep:</span>
              <span className={`min-w-0 truncate font-medium ${c.assignedTo ? "text-slate-900" : "text-slate-400"}`}>{c.assignedTo?.name ?? "None"}</span>
              {repPicker()}
            </div>
          )}
          {c.phone2 ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
              <span className="min-w-0 flex-1"><span className="block text-xs text-slate-500">2nd phone{c.phone2Label ? ` · ${c.phone2Label}` : ""}</span>
                <span className="block truncate text-sm font-medium text-slate-900">{phone(c.phone2)}</span></span>
              <CallButton phone={c.phone2} customerId={c.id} className="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-medium text-slate-700 active:bg-slate-200"><Svg d={ICON.call} />Call</CallButton>
              <a href={`sms:${c.phone2}`} className="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-medium text-slate-700 active:bg-slate-200"><Svg d={ICON.text} />Text</a>
            </div>
          ) : canEdit && <Link href={`${base}?edit=1#phone2`} className="mt-2 inline-block text-sm font-medium text-violet-700">＋ Add 2nd phone</Link>}
          <div className="mt-4 grid grid-cols-4 gap-2">
            {c.phone ? <CallButton phone={c.phone} customerId={c.id} className={tile}><Svg d={ICON.call} />Call</CallButton> : <span className={off}><Svg d={ICON.call} />Call</span>}
            {showTexts ? <Link href={tabHref("texts")} scroll={false} className={`${tile} relative`}><Svg d={ICON.text} />Text
              {unreadTexts > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-violet-600" aria-label="New texts" />}</Link>
              : <span className={off}><Svg d={ICON.text} />Text</span>}
            {c.email ? <a href={`mailto:${c.email}`} className={tile}><Svg d={ICON.email} />Email</a> : <span className={off}><Svg d={ICON.email} />Email</span>}
            {fullAddress ? <Directions address={fullAddress} className={tile}><Svg d={ICON.map} />Directions</Directions> : <span className={off}><Svg d={ICON.map} />Directions</span>}
          </div>
          {(bookHref || followHref) && (
            <div className={`mt-2 grid gap-2 ${bookHref && followHref ? "grid-cols-2" : ""}`}>
              {bookHref && <Link href={bookHref} className="flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 py-3 text-base font-semibold text-violet-800 hover:bg-violet-100 active:bg-violet-100"><Svg d={ICON.calendar} /><span className="sm:hidden">Book appt</span><span className="hidden sm:inline">Book appointment</span></Link>}
              {followHref && <Link href={followHref} className="flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 py-3 text-base font-semibold text-violet-800 hover:bg-violet-100 active:bg-violet-100"><Svg d={ICON.clock} />Follow-up</Link>}
            </div>
          )}
          {c.invoices.length > 0 && (
            <div className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-sm">
              <span className="text-slate-500">Balance due <b className={`ml-1 tabular-nums ${balance > 0 ? "text-amber-700" : "text-slate-900"}`}>{usd(balance, 2)}</b></span>
              <span className="text-slate-500">Paid <b className="ml-1 tabular-nums text-green-700">{usd(lifetime, 2)}</b></span>
            </div>
          )}
          </div>
        </>)}
      </section>

      {/* Phones and iPads: grey pill tabs (six fit a small phone only without the grey counts). Wide screens: underlined tabs named like Jobber's (notes live in the sidebar there). */}
      <nav className="flex gap-1 rounded-xl bg-slate-200/70 p-1 xl:gap-8 xl:rounded-none xl:border-b xl:border-slate-200 xl:bg-transparent xl:p-0 xl:px-2" aria-label="Customer sections">
        {shownTabs.map((t) => (
          <Link key={t} href={tabHref(t)} scroll={false} aria-current={t === tab ? "page" : undefined}
            className={`flex min-w-0 flex-auto items-center justify-center gap-1 rounded-lg px-0.5 py-2 text-[13px] font-medium sm:text-sm xl:-mb-px xl:flex-none xl:rounded-none xl:border-b-[3px] xl:px-1 xl:py-3 xl:text-base xl:font-semibold xl:shadow-none ${t === "notes" ? "xl:hidden" : ""} ${t === tab ? "bg-white text-slate-900 shadow-sm xl:border-violet-700 xl:bg-transparent" : "text-slate-600 hover:text-slate-900 xl:border-transparent"}`}>
            <span className="xl:hidden">{labels[t]}</span><span className="hidden xl:inline">{wideLabels[t]}</span>
            {counts[t] && <span className={`rounded-full px-1.5 text-xs ${t === "texts" ? "bg-violet-600 text-white" : "hidden text-slate-400 sm:inline"}`}>{counts[t]}</span>}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (<>
        <div className="hidden space-y-6 xl:block">
          <PropertiesCard addHref={canEdit ? `${base}?address=new#address-form` : undefined} properties={c.properties.map((pr) => ({ id: pr.id, billing: pr.isBilling,
            address: addressOf(pr), nickname: pr.name, editHref: canEdit ? `${base}?address=${pr.id}#address-form` : undefined,
            label: addressOf(pr) || pr.name || "Property" }))} />
          <WorkOverview rows={workRows} filter={workFilter} limit={8}
            filterHref={(k) => `${base}${k ? `?work=${k}` : ""}#work`}
            showAllHref={sp.all === "work" ? null : `${base}?all=work${workFilter ? `&work=${workFilter}` : ""}#work`}
            action={<PlusMenu label="New" items={createItems.slice(0, 5)} />}
            top={<>
              {canQuote && <NewQuoteForm customerId={c.id} inputClass={input} initialOpen={sp.new === "quote" || (c.isTest && !c.quotes.length)} cancelable
                className="flex gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3" />}
              {canInvoice && sp.new === "invoice" && can(perms, "financials") ? <StandaloneInvoiceForm customerId={c.id} back={`${base}?new=invoice`} cancelHref={`${base}#work`} hasJobs={c.jobs.length > 0} error={sp.error} /> : null}
            </>} />
          {can(perms, "financials") && c.invoices.length > 0 && (
            <BillingCard rows={payments.map((pm) => ({ id: pm.id, item: `${Number(pm.amount) < 0 ? "Refund" : "Payment"} · ${pm.method === "goodleap" ? "GoodLeap" : pm.method.toUpperCase() === "ACH" ? "ACH" : pm.method[0].toUpperCase() + pm.method.slice(1)}`,
              appliedTo: `Invoice #${pm.invoice.number}`, href: `/invoices/${pm.invoice.id}`, date: shortDate(pm.receivedAt), amount: usd(pm.amount, 2) }))} />
          )}
        </div>
        {(can(perms, "leads") || can(perms, "scheduling")) && <CheckinsCard customerId={c.id} canEdit={can(perms, "leads", "edit") || can(perms, "scheduling", "edit")} canCheckin={can(perms, "scheduling", "edit")}
          userId={session.user.id} repOnly={session.user.role.ownRecordsOnly} />}
        {(followUp || sp.followup) && (
          <section id="follow-up" className="space-y-2">
            {sp.followup && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">Follow-up scheduled. It&apos;s on the Calendar, and a reminder goes out 15 minutes before.</p>}
            {followUp && (
              <Link href={`/schedule/item/task/${followUp.id}`} className="flex items-center gap-3 rounded-xl border-2 border-rose-200 bg-white p-4 hover:bg-rose-50/40">
                <span className="text-2xl" aria-hidden>{FOLLOW_UP_ICON[followUp.followUp as keyof typeof FOLLOW_UP_ICON] ?? "⏰"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-rose-700">Next follow-up · {followUpLabel(followUp.followUp).replace("Follow-up ", "")}</span>
                  <span className={`block text-lg font-semibold ${followUp.dueAt < new Date() ? "text-red-700" : "text-slate-900"}`}>{taskWhen(followUp.dueAt, followUp.hasTime)}{followUp.dueAt < new Date() ? " · Overdue" : ""}</span>
                  <span className="block text-sm text-slate-500">For {followUp.assignees[0]?.user.name ?? followUp.createdBy.name}</span>
                </span>
                <span className="text-slate-400" aria-hidden>›</span>
              </Link>
            )}
          </section>
        )}
        {can(perms, "scheduling") && (
          <CustomerAppointments followHref={followHref} customerId={c.id} focusId={sp.appt} canEdit={can(perms, "scheduling", "edit")} canConfirm={canConfirmAppointments(perms, session.user.role.key)} canPickRep={!session.user.role.ownRecordsOnly} canChangeRep={canChangeRep(session.user.role.key)} canDelete={canDeleteAppointment(session.user.role.key)} userId={session.user.id}
            back={`/customers/${c.id}${sp.appt ? `?appt=${sp.appt}` : ""}`} saved={!!sp.apptSaved} deleted={!!sp.apptDeleted} booked={!!sp.booked} error={sp.apptError} />
        )}
        {/* Phones and iPads: the client's notes right on Overview, so a rep sees them without opening the Notes tab (Ron 2026-12-16). */}
        {notes.length > 0 && (
          <div className="xl:hidden">
            <NotesCard total={notes.length} allHref={tabHref("notes")}
              notes={notes.slice(0, 3).map((n) => ({ id: n.id, body: n.body ?? "", author: n.user?.name ?? null, when: stamp(n.occurredAt) }))} />
          </div>
        )}
        {can(perms, "quotes") && <SiteDrawingsCard customerId={c.id} canCreate={canQuote} canEdit={can(perms, "quotes", "edit")} deleted={sp.drawing === "deleted"} copied={sp.drawing === "copied"} />}
        <TasksPanel customer={{ id: c.id, name: c.displayName }} />

        <div className="space-y-4 xl:hidden">
        {(c.quotes.length > 0 || canQuote) && (
          <Group id="quotes" title="Quotes" count={c.quotes.length}
            action={canQuote && c.quotes.length > 0 && <a href={NEW_QUOTE_HASH} className="text-sm font-medium text-violet-700">＋ New</a>}>
            {canQuote && <NewQuoteForm customerId={c.id} inputClass={input} initialOpen={sp.new === "quote"} alwaysOpen={!c.quotes.length}
              className="mb-2 flex gap-2 rounded-xl border border-slate-200 bg-white p-3" />}
            {c.quotes.length > 0 && few("quotes", quoteRows, "quote")}
          </Group>
        )}
        {c.contracts.length > 0 && <Group id="contracts" title="Contracts" count={c.contracts.length}>{few("contracts", contractRows, "contract")}</Group>}
        {c.jobs.length > 0 && <Group id="jobs" title="Jobs" count={c.jobs.length}>{few("jobs", jobRows, "job")}</Group>}
        {seeCos && (changeOrders.length > 0 || (canCo && c.jobs.length > 0)) && (
          <Group id="change-orders" title="Change orders" count={changeOrders.length}
            action={canCo && c.jobs.length > 0 && <Link href={`/change-orders/new?customer=${c.id}`} className="text-sm font-medium text-violet-700">＋ New</Link>}>
            {changeOrders.length ? few("change-orders", coRows, "change")
              : <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm text-slate-500">Adding onto the project? Tap <b>＋ New</b> to make a change order and link it to their job.</p>}
          </Group>
        )}
        </div>
        {/* Sales reps can't open job pages, so their way to delete a job (their own, before money moves) is here. */}
        {c.jobs.length > 0 && !can(perms, "production") && canDeleteJob(session.user.role.key) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
            <span className="text-slate-500">Job made by mistake?</span>
            {c.jobs.map((j) => <Link key={j.id} href={`/jobs/${j.id}/delete`} className="rounded-md border border-red-300 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50">Delete job #{j.number}</Link>)}
          </div>
        )}
        {(c.jobs.length > 0 || c.reviewOptOut || reviews.length > 0) && (
          <Group id="review" title="Google review">
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
              {sp.reviewSent && <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-green-900">Review request sent to NiceJob.</p>}
              {sp.reviewError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">{sp.reviewError}</p>}
              {reviews.length ? (
                <ul className="space-y-1.5">{reviews.map((r) => { const st = reviewStatusLabel(r);
                  return <li key={r.id} className="flex items-start gap-2"><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${{ green: "bg-green-500", amber: "bg-amber-400", red: "bg-red-500", slate: "bg-slate-300" }[st.tone]}`} />
                    <span className="text-slate-700">{st.text}<span className="text-slate-400">{r.job ? ` · Job #${r.job.number}` : " · sent by hand"}</span></span></li>; })}</ul>
              ) : <p className="text-slate-500">No review request yet. One goes to NiceJob when their job is completed.</p>}
              {c.reviewOptOut ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <p><b>Review requests are switched off</b> for this customer{c.reviewOptOutNote ? `: “${c.reviewOptOutNote}”` : "."}</p>
                  {c.reviewOptOutAt && <p className="mt-0.5 text-xs text-amber-800">{optOutBy?.name ?? "Someone"} · {date(c.reviewOptOutAt)}</p>}
                  {canEdit && <form action={reviewOptOutAction} className="mt-2"><input type="hidden" name="customerId" value={c.id} />
                    <button className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-900">Turn review requests back on</button></form>}
                </div>
              ) : canEdit && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {c.email && <form action={reviewNowAction}><input type="hidden" name="customerId" value={c.id} />
                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-violet-700">Send review request now</button></form>}
                  </div>
                  <details className="group">
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700">🚫 Don&apos;t send review request</summary>
                    <form action={reviewOptOutAction} className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="off" value="1" />
                      <input name="note" placeholder="Why? (optional, e.g. unhappy with install)" className={`min-w-0 flex-1 ${input}`} />
                      <button className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white">Switch off review requests</button>
                    </form>
                  </details>
                </div>
              )}
            </div>
          </Group>
        )}
        <div className="space-y-4 xl:hidden">
        {can(perms, "financials") && (c.invoices.length > 0 || canInvoice) && (
          <Group id="invoices" title="Invoices" count={c.invoices.length} action={canInvoice && newLink("invoice")}>
            {canInvoice && sp.new === "invoice" && (
              <div className="mb-2">
                <StandaloneInvoiceForm customerId={c.id} back={`${base}?new=invoice`} cancelHref={`${base}#invoices`} hasJobs={c.jobs.length > 0} error={sp.error} />
              </div>
            )}
            {c.invoices.length > 0 ? few("invoices", invoiceRows, "invoice") : sp.new !== "invoice" && <p className="px-1 text-sm text-slate-500">No invoices yet.</p>}
          </Group>
        )}
        {(c.serviceCalls.length > 0 || (canService && c.jobs.length > 0)) && (
          <Group id="service" title="Service calls" count={c.serviceCalls.length}
            action={canService && <Link href={`/service/new?customer=${c.id}`} className="text-sm font-medium text-violet-700">＋ New</Link>}>
            {c.serviceCalls.length > 0 ? few("service", serviceRows, "service") : <p className="px-1 text-sm text-slate-500">No service calls.</p>}
          </Group>
        )}
        </div>
      </>)}

      {tab === "debrief" && debriefAccess && (<>
        <QualifyingCard customerId={c.id} canEdit={can(perms, "leads", "edit") || can(perms, "scheduling", "edit")} saved={!!sp.qualified} />
        <ModCallCards customerId={c.id} canEdit={can(perms, "leads", "edit") || can(perms, "scheduling", "edit")} />
        <DebriefList customerId={c.id} canCheckin={can(perms, "scheduling", "edit")} userId={session.user.id} repOnly={session.user.role.ownRecordsOnly} />
      </>)}

      {tab === "texts" && texts && (
        <section id="texts">
          <div className="mb-1 flex justify-end px-1"><Link href={`/texts/${c.id}`} className="text-sm text-violet-700">Full screen</Link></div>
          <TextConversation customerId={c.id} initial={texts.rows} optOut={texts.optOut} canSend={canSendTexts(perms)} ready={(await textingReady())} templates={textTemplates} story={await storyForCustomer(c.displayName)} onyx={can(perms, "ai")} />
        </section>
      )}

      {tab === "notes" && (
        <section className="space-y-3">
          {canEdit && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <NoteForm kind="note" customerId={c.id} who={c.displayName} placeholder="Add a note about this client" />
            </div>
          )}
          {notes.length ? (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">{notes.map((n) => (
              <li key={n.id} className="px-4 py-3">
                <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
                <p className="mt-1 text-xs text-slate-500">{n.user?.name ?? "System"} · {n.occurredAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</p>
              </li>))}
            </ul>
          ) : <p className="px-1 text-sm text-slate-500">No notes yet.</p>}
        </section>
      )}

      {tab === "photos" && photoData && photoAccess && (
        <PhotoBoard photos={photoData.photos} requirements={photoData.requirements} customerId={c.id} jobs={photoData.jobs} access={photoAccess}
          tags={Object.keys(PHOTO_TAGS)} share={photoData.share} defaultTag={photoData.jobs.some((j) => j.open) ? "during" : "site_survey"} />
      )}

      {tab === "details" && (<>
        {c.jobberId && <JobberHistory customerId={c.id} />}
        {c.opportunities.length > 0 && <Group title="Sales pipeline" count={c.opportunities.length}><RowList rows={dealRows.map((r) => ({ ...r, name: bare(r.name) ?? r.name }))} icon="deal" /></Group>}
        <div id="properties" className="scroll-mt-24 xl:hidden"><Group title="Addresses" count={c.properties.length}
          action={canEdit ? <Link href={`${base}?address=new#address-form`} className="text-sm font-medium text-violet-700">＋ Add</Link> : undefined}>
          {c.properties.length ? (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{c.properties.map((pr) => {
              const a = addressOf(pr);
              const body = <><Svg d={ICON.map} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{pr.street1 ?? pr.name ?? "Property"}</span>
                <span className="block truncate text-sm text-slate-500">{[pr.street1 && pr.name, [pr.city, pr.state, pr.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</span></span>
                {pr.isBilling && c.properties.length > 1 && <span className="text-sm text-slate-500">Main</span>}</>;
              const row = "flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left text-slate-400";
              return <li key={pr.id} className="flex items-center">{a ? <Directions address={a} className={`${row} hover:bg-slate-50 active:bg-slate-100`}>{body}</Directions> : <div className={row}>{body}</div>}
                {canEdit && <Link href={`${base}?address=${pr.id}#address-form`} className="shrink-0 self-stretch px-4 py-3 text-sm font-medium leading-[2.5rem] text-violet-700 hover:bg-violet-50">Edit</Link>}</li>;
            })}</ul>) : <p className="px-1 text-sm text-slate-500">No address on file yet.</p>}
        </Group></div>

        {can(perms, "financials") && <FinancingCard customerId={c.id} back={tabHref("details")} ok={sp.finok} error={sp.finerror}
          canLink={can(perms, "financials", "create") || can(perms, "financials", "edit")} canInstall={can(perms, "financials", "edit") || can(perms, "production", "edit")} />}
        {(await arcsiteReady()) && (() => {
          const open = c.opportunities.filter((o) => !o.stage.isLost);
          const projects = [...new Map([...c.opportunities.filter((o) => o.arcsiteProjectId).map((o) => [o.arcsiteProjectId!, o.title] as const),
            ...c.quotes.filter((q) => q.arcsiteProjectId).map((q) => [q.arcsiteProjectId!, q.title ?? "ArcSite project"] as const)])];
          return (
            <Collapsible title="ArcSite" count={projects.length}>
              {projects.length ? <ul className="space-y-2 text-sm">{projects.map(([pid, title]) => (
                <li key={pid} className="flex flex-wrap items-center gap-3"><span className="flex-1">{title} <span className="text-xs text-slate-500">· project {pid}</span></span>
                  <span className="text-xs text-slate-500">In the ArcSite app, look for {c.displayName}</span>
                  {canQuote && <form action={pullArcsiteProjectAction}><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="projectId" value={pid} />
                    <button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium">Pull latest design</button></form>}</li>))}</ul>
                : <p className="text-sm text-slate-500">No ArcSite project yet. One is made automatically when a sales appointment is booked.</p>}
              {!projects.length && open.length > 0 && canQuote && (
                <form action={createArcsiteProjectAction} className="mt-3"><input type="hidden" name="customerId" value={c.id} />
                  <button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium">Create ArcSite project now</button></form>)}
            </Collapsible>);
        })()}
        {recordings.length > 0 && (
          <Collapsible title="Sales recordings (Siro)" count={recordings.length}>
            <ul className="space-y-3 text-sm">{recordings.map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-100 p-3">
                <div className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{r.title ?? "Recording"}</b>
                  <span className="text-slate-500">{date(r.appointment?.startAt ?? r.recordedAt ?? r.createdAt)}{r.durationMs ? ` · ${Math.round(r.durationMs / 60_000)} min` : ""}</span>
                  {r.link && <a href={r.link} target="_blank" rel="noreferrer" className="ml-auto text-violet-700 hover:underline">Listen in Siro ↗</a>}</div>
                {r.summary && <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.summary}</p>}
                {Array.isArray(r.details) && r.details.length > 0 && (
                  <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">{(r.details as { name: string; value: string }[]).map((d, i) => (
                    <div key={i} className="flex gap-1"><dt className="text-slate-500">{d.name}:</dt><dd className="text-slate-800">{d.value}</dd></div>))}</dl>)}
              </li>))}</ul>
          </Collapsible>
        )}
        {canEdit && await (async () => {
          const link = await portalLink(c.id);
          const small = "rounded-md border border-slate-300 px-3 py-2 text-sm font-medium";
          return (
            <div id="portal" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-slate-900">Customer portal</p>
                <span className="text-sm text-slate-500">{c.portalSeenAt ? `Last opened ${date(c.portalSeenAt)}` : "Not opened yet"}</span></div>
              <p className="mt-1 text-sm text-slate-600">Their project status, schedule, documents, photos, warranty and messages in one place. They sign in at ryzeos.net/portal with their email or mobile number, or with the link in any Ryze email.</p>
              {sp.portal && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm text-slate-700">{sp.portal}</p>}
              <form action={sendPortalLinkAction} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="customerId" value={c.id} />
                {c.phone && (await textingReady()) && !c.textOptOut && <button name="by" value="text" className={small}>Text link</button>}
                {c.email && (await emailReady()) && <button name="by" value="email" className={small}>Email link</button>}
                <CopyLink text={link} label="Copy link" className={small} />
                <a href={link} target="_blank" rel="noreferrer" className={small}>Open as customer ↗</a>
              </form>
              <form action={revokePortalAction} className="mt-2"><input type="hidden" name="customerId" value={c.id} />
                <button className="text-xs text-slate-500 underline">Sign out everywhere</button></form>
            </div>);
        })()}
        <Collapsible title="Activity" count={c.activities.length}>
          <ul className="text-sm space-y-2">{c.activities.map((a) => <li key={a.id}><span className="text-slate-500">{date(a.occurredAt)} · {a.user?.name ?? "System"} · {a.type.replaceAll("_", " ")}</span><p className="whitespace-pre-wrap">{a.body}</p></li>)}</ul>
          {!c.activities.length && <p className="text-sm text-slate-500">No activity yet.</p>}
        </Collapsible>
        {(mayArchive || mayDelete) && (
          <div id="manage" className="scroll-mt-20 space-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div>
              <p className="font-semibold text-slate-900">Archive or delete</p>
              <p className="mt-0.5 text-sm text-slate-600">Archive hides {c.displayName} from the customer list and keeps everything. Delete removes them and their quotes, jobs and appointments for good.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {mayArchive && (c.archived ? (
                <form action={archiveCustomerAction}><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="archive" value="0" />
                  <button className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-800 sm:w-auto">Unarchive customer</button></form>
              ) : (
                <details className="confirm-pop">
                  <summary className="block cursor-pointer rounded-lg border border-slate-300 px-4 py-2.5 text-center text-sm font-medium text-slate-800">Archive customer</summary>
                  <form action={archiveCustomerAction} className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
                    <input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="archive" value="1" />
                    <p className="font-semibold text-slate-900">Archive {c.displayName}?</p>
                    <p className="text-sm text-slate-600">They come off the customer list. Their quotes, jobs, invoices and history are all kept, and anything already booked stays on the calendar. Find them again under the Archived filter or by searching their name.</p>
                    <button className="w-full rounded-xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white">Archive</button>
                  </form>
                </details>
              ))}
              {mayDelete && <Link href={`${base}/delete`} className="rounded-lg border border-red-300 px-4 py-2.5 text-center text-sm font-medium text-red-700 hover:bg-red-50">Delete customer…</Link>}
            </div>
          </div>
        )}
      </>)}
    </div>

      {/* Wide screens: Jobber-style sidebar. */}
      <aside className="hidden space-y-6 xl:block">
        <MoneyCard lifetime={usd(lifetime, 2)} balance={usd(balance, 2)} owing={balance > 0} />
        <TagsCard leadSource={c.leadSource?.name} tags={c.tags} extra={campaigns.length + ambassadorNames.length > 0 && <>
          {campaigns.map((t) => <span key={`ad-${t}`} className="rounded-full bg-violet-50 px-3 py-1 text-violet-800 ring-1 ring-violet-200" title="Campaign / ad">{t}</span>)}
          {/* Brand ambassador name(s) show as tags too (Ron, 2026-12-10). Read from the deal, so every event lead, old and new, gets them. */}
          {ambassadorNames.map((n) => <span key={`ba-${n}`} className="rounded-full bg-amber-100 px-3 py-1 text-amber-900" title="Brand ambassador who set it">{n}</span>)}
        </>} />
        <LastCommunicationCard when={lastComm ? stamp(lastComm.at) : null} what={lastComm?.what ?? null} body={lastComm?.body ?? null}
          href={lastComm?.href ? tabHref(lastComm.href as Tab) : null} />
        <NotesCard total={notes.length} allHref={tabHref("notes")}
          notes={notes.slice(0, 3).map((n) => ({ id: n.id, body: n.body ?? "", author: n.user?.name ?? null, when: stamp(n.occurredAt) }))}
          add={canEdit && (
            <NoteForm kind="note" customerId={c.id} who={c.displayName} placeholder="Add a note about this client" layout="stack" rows={3} button="Save note" />
          )} />
      </aside>
    </div>
  );
}
