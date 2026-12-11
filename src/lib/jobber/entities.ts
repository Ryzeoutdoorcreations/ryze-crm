/**
 * What the Jobber migration pulls, and how each Jobber record lands in RyzeOS.
 *
 * Field lists are generous on purpose: `select()` drops any name this API version doesn't have, so a renamed
 * field costs us that field, not the whole run. Rules for writing into RyzeOS:
 * - Records are matched on their Jobber id (never by name), so re-runs update instead of duplicating.
 * - Customers, addresses and the price book keep RyzeOS edits: Jobber only fills fields that are empty.
 * - Money records that came from Jobber (quotes, invoices, payments) follow Jobber, because Jobber is the record of them.
 * - A job's production stage is set only when the job is first created; after that the team moves it in RyzeOS.
 * - Nothing here sends a message, creates a deal, a commission, a payout, a review request or a crew member.
 */
import { Prisma, type PricingUnit } from "@prisma/client";
import type { Spec } from "./api";
import type { Ctx } from "./engine";
import { deletedJobberClientIds } from "../customer-delete";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

// ───────────── Small helpers ─────────────

const clean = (s?: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : s == null ? "" : String(s)) || null;
const d = (s?: unknown) => { const v = s ? new Date(String(s)) : null; return v && !isNaN(+v) ? v : null; };
const num = (...vals: unknown[]) => { for (const v of vals) if (v !== null && v !== undefined && v !== "" && !isNaN(Number(v))) return Number(v); return null; };
const money = (...vals: unknown[]) => new Prisma.Decimal(num(...vals) ?? 0);
const low = (s?: unknown) => (clean(s) ?? "").toLowerCase();
const STATES: Record<string, string> = { arizona: "AZ", texas: "TX", california: "CA", nevada: "NV", utah: "UT", "new mexico": "NM", colorado: "CO" };
const state = (s?: unknown) => { const c = clean(s); return c ? STATES[c.toLowerCase()] ?? c.toUpperCase().slice(0, 2) : null; };
const nodes = (c: unknown): Any[] => (Array.isArray(c) ? c : Array.isArray((c as Any)?.nodes) ? (c as Any).nodes : Array.isArray((c as Any)?.edges) ? (c as Any).edges.map((e: Any) => e.node) : []);
const personName = (u?: Any | null) => clean(u?.name?.full ?? u?.name ?? [u?.name?.first, u?.name?.last].filter(Boolean).join(" ") ?? u?.fullName);
const TEST_NAMES = [/\btest\b/i, /butters mcbutters/i, /^ddl\b/i];
const isTest = (name: string) => TEST_NAMES.some((r) => r.test(name));

/** Jobber custom fields as [{ label, value }]. */
export function customFields(list: unknown): { label: string; value: string }[] | null {
  const out = (Array.isArray(list) ? list : []).map((f: Any) => {
    const label = clean(f.label ?? f.customFieldConfiguration?.name) ?? "Field";
    const v = f.valueText ?? f.valueNumeric ?? f.valueDropdown ?? (typeof f.valueTrueFalse === "boolean" ? (f.valueTrueFalse ? "Yes" : "No") : null)
      ?? (f.valueLink ? [f.valueLink.text, f.valueLink.url].filter(Boolean).join(" ") : null)
      ?? (f.valueArea ? `${f.valueArea.length ?? "?"} × ${f.valueArea.width ?? "?"}` : null) ?? f.value;
    return { label, value: v == null ? "" : String(v) };
  }).filter((f) => f.value !== "");
  return out.length ? out : null;
}

function unitFor(name: string): PricingUnit {
  const n = name.toLowerCase();
  if (/sq\.? ?ft|square f|sqft|per sf\b/.test(n)) return "SQFT";
  if (/lin(ear)?\.? ?f(oo)?t|\blf\b|per foot/.test(n)) return "LINFT";
  if (/\bhour|\bhr\b/.test(n)) return "HOUR";
  return "EACH";
}

// ───────────── Field lists ─────────────

const NAME: Spec = ["full", "first", "last"];
const USER_REF: Spec = ["id", ["name", NAME], ["email", ["raw"]]];
const CUSTOM: Spec = ["label", "valueText", "valueNumeric", "valueDropdown", "valueTrueFalse", ["valueLink", ["text", "url"]], ["valueArea", ["length", "width"]], ["customFieldConfiguration", ["name"]]];
const ADDRESS: Spec = ["street1", "street2", "city", "province", "postalCode", "country", ["coordinates", ["latitude", "longitude", "latitudeString", "longitudeString"]]];
const LINE: Spec = ["id", "name", "description", "quantity", "unitPrice", "unitCost", "totalPrice", "totalCost", "taxable", "optional", "recommended", "category", "createdAt", ["linkedProductOrService", ["id", "name"]]];
const PAYMENT: Spec = ["id", "amount", "adjustmentType", "paymentType", "paymentMethod", "paymentOrigin", "entryDate", "receivedDate", "createdAt", "updatedAt", "details", "notes", "referenceNumber", "tipAmount", ["invoice", ["id"]], ["client", ["id"]]];
const FILE: Spec = ["id", "fileName", "url", "contentType", "fileSize", "createdAt"];
const NOTE: Spec = ["id", "message", "createdAt", "updatedAt", "pinned", ["createdBy", ["id", ["name", NAME]]], ["fileAttachments", FILE, { first: 5 }]];
export const VISIT: Spec = ["id", "title", "visitStatus", "status", "startAt", "endAt", "completedAt", "allDay", "isComplete", "createdAt", "updatedAt", "instructions",
  ["job", ["id"]], ["client", ["id"]], ["completedBy", USER_REF], ["assignedUsers", USER_REF, { first: 10 }]];

export type Phase = {
  key: string;
  label: string;
  /** Root query field names to try, newest first */
  roots: string[];
  /** Singular query for one record (used to fetch the rest of a long nested list) */
  singular: string;
  spec: Spec;
  pageSize: number;
  /** Use filter: { updatedAt } on incremental runs when Jobber supports it */
  incremental?: boolean;
  /** "notes" phases fetch notes and attachments for records already pulled; "files" and "reconcile" are special */
  kind?: "records" | "notes" | "files" | "reconcile";
  /** For notes phases: which records' notes */
  parent?: string;
  /** RyzeOS table that counts imported rows (for reconciliation) */
  model?: string;
  map?: (ctx: Ctx, n: Any) => Promise<void>;
};

// ───────────── Mapping ─────────────

async function mapUser(ctx: Ctx, u: Any) {
  const email = low(u.email?.raw ?? u.email);
  const local = email ? await ctx.db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, jobberId: true } }) : null;
  if (!local) { ctx.note("users", `No RyzeOS login for Jobber user ${personName(u) ?? u.id}${email ? ` (${email})` : ""}`); ctx.skip("users"); return; }
  // Links only; never creates a login.
  await ctx.put("users", u.id, "user", { jobberId: u.id }, { existingId: local.id, fillOnly: ["jobberId"] });
}

async function mapProduct(ctx: Ctx, p: Any) {
  const name = clean(p.name) ?? "Unnamed";
  await ctx.put("products", p.id, "product", {
    name, description: clean(p.description), category: low(p.category) || "service", unit: unitFor(`${name} ${p.description ?? ""}`),
    price: money(p.defaultUnitPrice, p.unitPrice, p.defaultPrice), materialCost: money(p.internalUnitCost, p.defaultUnitCost, p.internalCost, p.cost),
    taxable: !!p.taxable, active: p.archived === true || p.visible === false ? false : p.active !== false,
  }, { fillOnly: ["name", "description", "category", "unit", "price", "materialCost", "taxable", "active"] });
}

async function mapClient(ctx: Ctx, c: Any) {
  // Deleted in RyzeOS on purpose (David, 2026-12-07): don't bring them back. Their quotes, jobs and invoices then fail with
  // "Its client isn't in RyzeOS yet", which is what we want.
  if ((await deletedJobberClientIds()).has(c.id)) return ctx.fail("clients", c.id, "Deleted in RyzeOS, so not imported again");
  const emails = nodes(c.emails), phones = nodes(c.phones);
  const email = clean((emails.find((e) => e.primary) ?? emails[0])?.address ?? c.email)?.toLowerCase() ?? null;
  const phone = clean((phones.find((p) => p.primary) ?? phones[0])?.number ?? c.phone);
  const b = c.billingAddress && clean(c.billingAddress.street1) && clean(c.billingAddress.street1)!.toUpperCase() !== "TRUE" ? c.billingAddress : null;
  const name = clean(c.name) ?? ([c.firstName, c.lastName].filter(Boolean).join(" ") || clean(c.companyName) || "Unnamed");
  const cf = customFields(c.customFields);
  const tags = nodes(c.tags).map((t) => clean(t.label ?? t.name ?? t)).filter(Boolean) as string[];
  const id = await ctx.put("clients", c.id, "customer", {
    displayName: name, firstName: clean(c.firstName), lastName: clean(c.lastName), companyName: clean(c.companyName), email, phone,
    billingStreet1: clean(b?.street1), billingStreet2: clean(b?.street2), billingCity: clean(b?.city), billingState: state(b?.province), billingZip: clean(b?.postalCode),
    archived: !!c.isArchived, isTest: isTest(name), createdAt: d(c.createdAt) ?? undefined, customFields: cf,
  }, { fillOnly: ["displayName", "firstName", "lastName", "companyName", "email", "phone", "billingStreet1", "billingStreet2", "billingCity", "billingState", "billingZip"], createOnly: ["archived", "isTest", "createdAt"], addTags: tags });
  // Lead source: Jobber's source attribution or a "Lead Source" custom field; only fills an empty source.
  const src = clean(c.sourceAttribution?.sourceText ?? c.sourceAttribution?.source ?? c.leadSource) ?? cf?.find((f) => /lead ?source|source/i.test(f.label))?.value ?? null;
  if (id && src && !ctx.dry) await ctx.setLeadSource(id, src);
}

async function mapProperty(ctx: Ctx, p: Any) {
  const customerId = await ctx.resolve("customer", p.client?.id);
  if (!customerId) return ctx.fail("properties", p.id, "Its client isn't in RyzeOS yet");
  const a = p.address ?? {};
  const lat = num(a.coordinates?.latitude, a.coordinates?.latitudeString), lng = num(a.coordinates?.longitude, a.coordinates?.longitudeString);
  await ctx.put("properties", p.id, "property", {
    customerId, name: clean(p.name), street1: clean(a.street1), street2: clean(a.street2), city: clean(a.city), state: state(a.province), zip: clean(a.postalCode),
    isBilling: !!p.isBillingAddress, latitude: lat, longitude: lng, customFields: customFields(p.customFields),
  }, { fillOnly: ["name", "street1", "street2", "city", "state", "zip", "latitude", "longitude"], createOnly: ["customerId", "isBilling"] });
}

/** Requests are history (the sales pipeline started fresh, David 2026-11-27): a note on the customer's timeline, plus the assessment if there was one. */
async function mapRequest(ctx: Ctx, r: Any) {
  const customerId = await ctx.resolve("customer", r.client?.id);
  if (!customerId) return ctx.fail("requests", r.id, "Its client isn't in RyzeOS yet");
  const status = clean(r.requestStatus ?? r.status);
  const lines = [`Jobber request${r.title ? `: ${clean(r.title)}` : ""}${status ? ` (${status.toLowerCase().replace(/_/g, " ")})` : ""}`,
    clean(r.source) && `Source: ${clean(r.source)}`, clean(r.details ?? r.description), clean(r.jobberWebUri)].filter(Boolean);
  await ctx.put("requests", r.id, "activity", { type: "note", body: lines.join("\n"), customerId, occurredAt: d(r.createdAt) ?? new Date() }, { createOnly: ["customerId"] });
  const a = r.assessment;
  if (a?.id && a.startAt) {
    const who = nodes(a.assignedUsers).map(personName).filter(Boolean).join(", ");
    await ctx.put("requests", a.id, "activity", { type: "appointment", customerId, occurredAt: d(a.startAt) ?? new Date(),
      body: [`Jobber assessment${a.title ? `: ${clean(a.title)}` : ""}${who ? ` with ${who}` : ""}`, a.completedAt ? `Completed ${d(a.completedAt)?.toISOString().slice(0, 10)}` : "Not marked complete in Jobber", clean(a.instructions)].filter(Boolean).join("\n") },
    { createOnly: ["customerId"] });
  }
}

const QUOTE_STATUS: Record<string, string> = { awaiting_response: "sent", converted: "converted", approved: "approved", draft: "draft", archived: "archived", changes_requested: "changes_requested" };

async function mapQuote(ctx: Ctx, q: Any) {
  const customerId = await ctx.resolve("customer", q.client?.id);
  if (!customerId) return ctx.fail("quotes", q.id, "Its client isn't in RyzeOS yet");
  const raw = low(q.quoteStatus ?? q.status);
  const status = raw === "awaiting_response" && q.clientHubViewedAt ? "viewed" : QUOTE_STATUS[raw] ?? (raw || "draft");
  const number = num(q.quoteNumber);
  if (number == null) return ctx.fail("quotes", q.id, "No quote number");
  const amounts = q.amounts ?? {};
  const id = await ctx.put("quotes", q.id, "quote", {
    number, title: clean(q.title), status, jobberStatus: raw || null, customerId, propertyId: await ctx.resolve("property", q.property?.id),
    total: money(amounts.total, q.total), discount: money(amounts.discountAmount), sentAt: d(q.sentAt), viewedAt: d(q.clientHubViewedAt), approvedAt: d(q.approvedAt ?? q.convertedAt),
    jobberUrl: clean(q.jobberWebUri), notes: clean(q.message), jobberSalesperson: personName(q.salesperson), customFields: customFields(q.customFields), createdAt: d(q.createdAt) ?? undefined,
  }, { createOnly: ["createdAt"], fillOnly: ["notes"] });
  if (!id) return;
  await ctx.salesperson(customerId, q.salesperson);
  // Line items go on the quote's "Option A" (RyzeOS quotes hold options).
  const lines = nodes(q.lineItems);
  let optionId: string | null = null;
  if (!ctx.dry) {
    const opt = await ctx.db.quoteOption.findFirst({ where: { quoteId: id }, orderBy: { order: "asc" }, select: { id: true } });
    optionId = opt?.id ?? (await ctx.db.quoteOption.create({ data: { quoteId: id, name: "Option A", selected: status === "converted" || status === "approved" } })).id;
  }
  for (const [i, l] of lines.entries()) {
    const qty = num(l.quantity) ?? 1;
    await ctx.put("line_items", l.id, "quoteLineItem", {
      optionId: optionId ?? "dry", productId: await ctx.resolve("product", l.linkedProductOrService?.id), name: clean(l.name) ?? "Item", description: clean(l.description),
      quantity: new Prisma.Decimal(qty), unit: unitFor(`${l.name ?? ""} ${l.description ?? ""}`), unitPrice: money(l.unitPrice, qty ? (num(l.totalPrice) ?? 0) / qty : 0),
      unitCost: money(l.unitCost), isOptional: !!l.optional, order: i,
    }, { child: true });
  }
}

const JOB_STAGE: Record<string, string> = { archived: "closed_out", requires_invoicing: "payment_pending", action_required: "pre_production", unscheduled: "pre_production",
  upcoming: "materials_ordered", today: "in_progress", late: "in_progress", active: "in_progress", on_hold: "on_hold" };

async function mapJob(ctx: Ctx, j: Any) {
  const customerId = await ctx.resolve("customer", j.client?.id);
  if (!customerId) return ctx.fail("jobs", j.id, "Its client isn't in RyzeOS yet");
  const number = num(j.jobNumber);
  if (number == null) return ctx.fail("jobs", j.id, "No job number");
  const raw = low(j.jobStatus ?? j.status);
  const id = await ctx.put("jobs", j.id, "job", {
    number, title: clean(j.title), customerId, propertyId: await ctx.resolve("property", j.property?.id), quoteId: await ctx.resolve("quote", j.quote?.id),
    stageId: await ctx.stage(JOB_STAGE[raw] ?? (j.completedAt ? "closed_out" : "newly_sold")), stageEnteredAt: d(j.updatedAt) ?? new Date(),
    jobberStatus: raw || null, contractValue: money(j.total, j.amounts?.total), startAt: d(j.startAt), endAt: d(j.endAt), completedAt: d(j.completedAt),
    jobberUrl: clean(j.jobberWebUri), jobberSalesperson: personName(j.salesperson), customFields: customFields(j.customFields), createdAt: d(j.createdAt) ?? undefined,
    // Kept with its line breaks: crews read it like a list.
    jobberInstructions: typeof j.instructions === "string" && j.instructions.trim() ? j.instructions.trim() : null,
  }, { createOnly: ["stageId", "stageEnteredAt", "createdAt", "customerId"] });
  if (!id) return;
  await ctx.salesperson(customerId, j.salesperson);
  for (const [i, l] of nodes(j.lineItems).entries()) {
    const qty = num(l.quantity) ?? 1;
    await ctx.put("line_items", l.id, "jobLineItem", { jobId: id, name: clean(l.name) ?? "Item", description: clean(l.description), quantity: new Prisma.Decimal(qty),
      unitPrice: money(l.unitPrice), unitCost: num(l.unitCost) == null ? null : money(l.unitCost), total: money(l.totalPrice, qty * (num(l.unitPrice) ?? 0)), order: i }, { child: true });
  }
  // Older API versions only list visits under each job.
  for (const v of nodes(j.visits)) await mapVisit(ctx, { ...v, job: { id: j.id } });
}

async function mapVisit(ctx: Ctx, v: Any) {
  const names = nodes(v.assignedUsers).map(personName).filter(Boolean) as string[];
  const id = await ctx.put("visits", v.id, "visit", {
    jobId: await ctx.resolve("job", v.job?.id), title: clean(v.title), status: low(v.visitStatus ?? v.status) || (v.isComplete || v.completedAt ? "completed" : "scheduled"),
    allDay: !!v.allDay, startAt: d(v.startAt), endAt: d(v.endAt), completedAt: d(v.completedAt), completedBy: personName(v.completedBy) ?? clean(v.completedBy),
    instructions: clean(v.instructions), jobberAssignees: names, createdAt: d(v.createdAt) ?? undefined,
  }, { createOnly: ["createdAt"] });
  // Link to crew members David has already set up with the same name; never creates crews (he adds them himself).
  if (id && !ctx.dry && names.length) {
    const crews = await ctx.db.crewMember.findMany({ where: { name: { in: names, mode: "insensitive" } }, select: { id: true } });
    for (const c of crews) await ctx.db.visitAssignment.upsert({ where: { visitId_crewMemberId: { visitId: id, crewMemberId: c.id } }, update: {}, create: { visitId: id, crewMemberId: c.id } });
  }
}

async function mapInvoice(ctx: Ctx, i: Any) {
  const customerId = await ctx.resolve("customer", i.client?.id);
  if (!customerId) return ctx.fail("invoices", i.id, "Its client isn't in RyzeOS yet");
  const number = num(i.invoiceNumber);
  if (number == null) return ctx.fail("invoices", i.id, "No invoice number");
  const a = i.amounts ?? {};
  const total = num(a.total, i.total) ?? 0, balance = num(a.invoiceBalance, i.balance) ?? 0, paid = num(a.paymentsTotal, i.paid) ?? Math.max(0, total - balance);
  const raw = low(i.invoiceStatus ?? i.status);
  // Jobber marks deposits as "paid" while a balance remains; that is a partial payment.
  const status = raw === "paid" && balance > 0.01 ? "partial" : raw === "voided" ? "void" : raw === "awaiting_payment" ? "sent" : raw || "draft";
  const jobJobberId = nodes(i.jobs)[0]?.id;
  const id = await ctx.put("invoices", i.id, "invoice", {
    number, subject: clean(i.subject), status, jobberStatus: raw || null, customerId, jobId: await ctx.resolve("job", jobJobberId),
    total: new Prisma.Decimal(total), paid: new Prisma.Decimal(paid), balance: new Prisma.Decimal(balance), issuedAt: d(i.issuedDate), dueAt: d(i.dueDate),
    jobberUrl: clean(i.jobberWebUri), jobberAmounts: Object.keys(a).length ? a : null, customFields: customFields(i.customFields), createdAt: d(i.createdAt) ?? undefined,
  }, { createOnly: ["createdAt"] });
  if (!id) return;
  for (const [n, l] of nodes(i.lineItems).entries()) {
    const qty = num(l.quantity) ?? 1;
    await ctx.put("line_items", l.id, "invoiceLineItem", { invoiceId: id, name: clean(l.name) ?? "Item", description: clean(l.description), quantity: new Prisma.Decimal(qty),
      unitPrice: money(l.unitPrice), unitCost: num(l.unitCost) == null ? null : money(l.unitCost), total: money(l.totalPrice, qty * (num(l.unitPrice) ?? 0)), taxable: !!l.taxable, order: n }, { child: true });
  }
  for (const p of nodes(i.paymentRecords)) await mapPayment(ctx, { ...p, invoice: { id: i.id } }, id);
}

/** A Jobber payment record on an invoice. Refunds are saved as negative amounts. Recording history never re-sends a receipt or a payment request. */
async function mapPayment(ctx: Ctx, p: Any, invoiceId?: string | null) {
  invoiceId ??= await ctx.resolve("invoice", p.invoice?.id);
  if (!invoiceId) { ctx.note("payments", `Payment ${p.id} isn't on an invoice (an unapplied deposit); kept in the raw backup`); ctx.skip("payments"); return; }
  await ctx.raw("payments", p);
  const kind = low(p.adjustmentType ?? p.paymentOrigin);
  const sign = /refund|reversal|chargeback/.test(kind) ? -1 : 1;
  const method = low(p.paymentMethod ?? p.paymentType).replace(/\s+/g, "_") || "other";
  await ctx.put("payments", p.id, "payment", {
    invoiceId, amount: new Prisma.Decimal(Math.abs(num(p.amount) ?? 0) * sign), method: /goodleap|financ/.test(method) ? "financing" : /card|credit/.test(method) ? "card" : /ach|bank|transfer|eft/.test(method) ? "ach" : /check|cheque/.test(method) ? "check" : /cash/.test(method) ? "cash" : method,
    reference: clean(p.referenceNumber), note: [kind && kind !== "payment" ? kind.replace(/_/g, " ") : null, clean(p.details ?? p.notes)].filter(Boolean).join(" · ") || null,
    receivedAt: d(p.entryDate ?? p.receivedDate ?? p.createdAt) ?? new Date(),
  }, { child: true });
}

async function mapExpense(ctx: Ctx, e: Any) {
  await ctx.put("expenses", e.id, "jobExpense", {
    jobId: await ctx.resolve("job", e.linkedJob?.id ?? e.job?.id), title: clean(e.title) ?? "Expense", description: clean(e.description), total: money(e.total, e.amount), date: d(e.date ?? e.createdAt),
    enteredBy: personName(e.enteredBy), paidBy: personName(e.paidBy) ?? clean(e.paidBy), reimbursableTo: personName(e.reimbursableTo), createdAt: d(e.createdAt) ?? undefined,
  });
}

async function mapTimesheet(ctx: Ctx, t: Any) {
  const start = d(t.startAt), end = d(t.endAt);
  const secs = num(t.finalDuration, t.duration) ?? (start && end ? Math.round((+end - +start) / 1000) : null);
  await ctx.put("timesheets", t.id, "jobTimesheet", {
    jobId: await ctx.resolve("job", t.job?.id ?? t.visit?.job?.id), userName: personName(t.user), userId: await ctx.resolve("user", t.user?.id),
    startAt: start, endAt: end, durationSeconds: secs == null ? null : Math.round(secs), label: clean(t.label), note: clean(t.note), approved: typeof t.approved === "boolean" ? t.approved : null, createdAt: d(t.createdAt) ?? undefined,
  });
}

/** Notes become entries on the customer's timeline; their files are queued for download. */
async function mapNotes(ctx: Ctx, parent: string, n: Any) {
  const customerId = parent === "clients" ? await ctx.resolve("customer", n.id) : await ctx.resolve("customer", n.client?.id);
  const entity = `notes_${parent}`;
  if (!customerId) return ctx.fail(entity, n.id, "Its client isn't in RyzeOS yet");
  const jobId = parent === "jobs" ? await ctx.resolve("job", n.id) : null;
  const quoteId = parent === "quotes" ? await ctx.resolve("quote", n.id) : null;
  const invoiceId = parent === "invoices" ? await ctx.resolve("invoice", n.id) : null;
  const where = { clients: "", requests: " (on a request)", quotes: " (on a quote)", jobs: "", invoices: " (on an invoice)" }[parent] ?? "";
  const files: Any[] = [...nodes(n.noteAttachments)];
  for (const note of nodes(n.notes)) {
    files.push(...nodes(note.fileAttachments));
    if (!clean(note.message)) continue;
    await ctx.raw("notes", note);
    await ctx.put(entity, note.id, "activity", { type: "note", customerId, jobId, occurredAt: d(note.createdAt) ?? new Date(),
      body: `${clean(note.message)}\n— ${personName(note.createdBy) ?? "Jobber"}, in Jobber${where}` }, { createOnly: ["customerId"] });
  }
  for (const f of files) await ctx.queueFile({ parent, parentJobberId: n.id, customerId, jobId, quoteId, invoiceId, file: f });
}

// ───────────── The run's phases, in order ─────────────

export const PHASES: Phase[] = [
  { key: "users", label: "Team members", roots: ["users"], singular: "user", pageSize: 50, spec: ["id", ["name", NAME], ["email", ["raw"]], "status", "isAccountOwner", "isAccountAdmin", "createdAt"], map: mapUser, model: "user" },
  { key: "products", label: "Products & services", roots: ["productOrServices", "productsAndServices", "products"], singular: "productOrService", pageSize: 50, model: "product",
    spec: ["id", "name", "description", "category", "defaultUnitCost", "defaultUnitPrice", "unitPrice", "internalUnitCost", "markup", "taxable", "visible", "archived", "durationMinutes", "createdAt", "updatedAt"], map: mapProduct },
  { key: "clients", label: "Clients", roots: ["clients"], singular: "client", pageSize: 40, incremental: true, model: "customer",
    spec: ["id", "name", "firstName", "lastName", "companyName", "isCompany", "isLead", "isArchived", "title", "jobberWebUri", "createdAt", "updatedAt",
      ["emails", ["address", "primary", "description"]], ["phones", ["number", "primary", "description", "smsAllowed"]], ["billingAddress", ADDRESS],
      ["tags", ["label"], { first: 20 }], ["sourceAttribution", ["source", "sourceText"]], ["customFields", CUSTOM]], map: mapClient },
  { key: "properties", label: "Properties", roots: ["properties"], singular: "property", pageSize: 50, incremental: true, model: "property",
    spec: ["id", "name", "isBillingAddress", "jobberWebUri", "createdAt", "updatedAt", ["address", ADDRESS], ["client", ["id"]], ["customFields", CUSTOM]], map: mapProperty },
  { key: "requests", label: "Requests & assessments", roots: ["requests"], singular: "request", pageSize: 30, incremental: true,
    spec: ["id", "title", "requestStatus", "status", "source", "details", "jobberWebUri", "createdAt", "updatedAt", ["client", ["id"]], ["property", ["id"]],
      ["assessment", ["id", "title", "startAt", "endAt", "completedAt", "instructions", ["assignedUsers", USER_REF, { first: 5 }]]], ["customFields", CUSTOM]], map: mapRequest },
  { key: "quotes", label: "Quotes", roots: ["quotes"], singular: "quote", pageSize: 15, incremental: true, model: "quote",
    spec: ["id", "quoteNumber", "title", "quoteStatus", "status", "message", "jobberWebUri", "createdAt", "updatedAt", "sentAt", "approvedAt", "convertedAt", "clientHubViewedAt",
      "depositAmountUnallocated", "total", ["amounts", ["subtotal", "total", "discountAmount", "taxAmount", "depositAmount", "outstandingDepositAmount", "nonTaxAmount"]],
      ["client", ["id"]], ["property", ["id"]], ["salesperson", USER_REF], ["request", ["id"]], ["customFields", CUSTOM],
      ["depositRecords", PAYMENT, { first: 5 }], ["lineItems", LINE, { first: 30 }]], map: mapQuote },
  { key: "jobs", label: "Jobs", roots: ["jobs"], singular: "job", pageSize: 15, incremental: true, model: "job",
    spec: ["id", "jobNumber", "title", "jobStatus", "status", "jobType", "billingType", "instructions", "jobberWebUri", "createdAt", "updatedAt", "startAt", "endAt", "completedAt", "total",
      ["client", ["id"]], ["property", ["id"]], ["quote", ["id"]], ["salesperson", USER_REF], ["customFields", CUSTOM], ["lineItems", LINE, { first: 30 }]], map: mapJob },
  { key: "visits", label: "Visits", roots: ["visits"], singular: "visit", pageSize: 40, incremental: true, model: "visit", spec: VISIT, map: mapVisit },
  { key: "invoices", label: "Invoices & payments", roots: ["invoices"], singular: "invoice", pageSize: 10, incremental: true, model: "invoice",
    spec: ["id", "invoiceNumber", "subject", "invoiceStatus", "status", "message", "jobberWebUri", "createdAt", "updatedAt", "issuedDate", "dueDate", "receivedDate", "total",
      ["amounts", ["subtotal", "total", "invoiceBalance", "paymentsTotal", "depositAmount", "discountAmount", "taxAmount", "tipsTotal"]],
      ["client", ["id"]], ["jobs", ["id"], { first: 3 }], ["customFields", CUSTOM], ["lineItems", LINE, { first: 30 }], ["paymentRecords", PAYMENT, { first: 15 }]], map: mapInvoice },
  { key: "expenses", label: "Expenses", roots: ["expenses"], singular: "expense", pageSize: 50, incremental: true, model: "jobExpense",
    spec: ["id", "title", "description", "total", "date", "createdAt", "updatedAt", ["linkedJob", ["id"]], ["enteredBy", USER_REF], ["paidBy", USER_REF], ["reimbursableTo", USER_REF]], map: mapExpense },
  { key: "timesheets", label: "Timesheets", roots: ["timeSheetEntries", "timesheetEntries"], singular: "timeSheetEntry", pageSize: 50, incremental: true, model: "jobTimesheet",
    spec: ["id", "startAt", "endAt", "finalDuration", "label", "note", "approved", "payable", "createdAt", "updatedAt", ["user", USER_REF], ["job", ["id"]], ["visit", ["id", ["job", ["id"]]]]], map: mapTimesheet },
  ...(["clients", "requests", "quotes", "jobs", "invoices"] as const).map((parent): Phase => ({
    key: `notes_${parent}`, label: `Notes & files on ${parent}`, roots: [parent], singular: { clients: "client", requests: "request", quotes: "quote", jobs: "job", invoices: "invoice" }[parent],
    pageSize: 10, incremental: true, kind: "notes", parent,
    spec: ["id", ...(parent === "clients" ? [] : [["client", ["id"]] as [string, Spec]]), ["notes", NOTE, { first: 5 }], ["noteAttachments", FILE, { first: 5 }]],
    map: (ctx, n) => mapNotes(ctx, parent, n),
  })),
  { key: "files", label: "Downloading files & photos", roots: [], singular: "", pageSize: 4, spec: [], kind: "files" },
  { key: "reconcile", label: "Checking totals against Jobber", roots: [], singular: "", pageSize: 0, spec: [], kind: "reconcile" },
];

export const SINGULAR: Record<string, string> = Object.fromEntries(PHASES.filter((p) => p.kind !== "notes" && p.singular).map((p) => [p.key, p.singular]));
