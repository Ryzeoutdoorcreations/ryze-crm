/**
 * Loads the Jobber export (JSON files written by the read-only export) into the CRM database.
 * Safe to re-run: every record is upserted on its Jobber id.
 *
 *   JOBBER_EXPORT_DIR=/path/to/jobber-export npm run import:jobber
 */
import { PrismaClient, PipelineKind, PricingUnit, Prisma } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

const db = new PrismaClient();
const DIR = process.env.JOBBER_EXPORT_DIR ?? "/mnt/project-files/jobber-export";
type Any = Record<string, any>;
const load = (name: string): Any[] => {
  const f = path.join(DIR, `${name}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : [];
};

const TEST_NAMES = [/\btest\b/i, /butters mcbutters/i, /^ddl\b/i];
const isTest = (name: string) => TEST_NAMES.some((r) => r.test(name));
const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim() || null;
const STATES: Record<string, string> = { arizona: "AZ", texas: "TX", california: "CA", nevada: "NV", utah: "UT", "new mexico": "NM", colorado: "CO" };
const state = (s?: string | null) => { const c = clean(s); return c ? STATES[c.toLowerCase()] ?? c.toUpperCase().slice(0, 2) : null; };
const addr = (a?: Any | null) => {
  const street = clean(a?.street1);
  return street && street.toUpperCase() !== "TRUE" ? a : null; // Jobber has "TRUE" in some billing addresses
};
const d = (s?: string | null) => (s ? new Date(s) : null);
const money = (n?: number | null) => new Prisma.Decimal(n ?? 0);

function unitFor(name: string): PricingUnit {
  const n = name.toLowerCase();
  if (/sq\.? ?ft|square f|sqft|per sf\b/.test(n)) return "SQFT";
  if (/lin(ear)?\.? ?f(oo)?t|\blf\b|per foot/.test(n)) return "LINFT";
  if (/\bhour|\bhr\b/.test(n)) return "HOUR";
  return "EACH";
}

async function main() {
  const clients = load("clients"), properties = load("properties"), requests = load("requests"),
    quotes = load("quotes"), jobs = load("jobs"), visits = load("visits"), invoices = load("invoices"),
    products = load("products_services");
  const stats: Record<string, number> = {};
  const bump = (k: string, n = 1) => (stats[k] = (stats[k] ?? 0) + n);

  // ── Customers: full records first, then stubs for anyone only referenced by a quote, job or invoice.
  const custId = new Map<string, string>();
  async function upsertCustomer(jobberId: string, data: Prisma.CustomerCreateInput) {
    const c = await db.customer.upsert({ where: { jobberId }, update: data, create: { ...data, jobberId } });
    custId.set(jobberId, c.id);
    return c.id;
  }
  for (const c of clients) {
    const b = addr(c.billingAddress);
    const name = clean(c.name) ?? "Unnamed";
    await upsertCustomer(c.id, {
      displayName: name, firstName: clean(c.firstName), lastName: clean(c.lastName), companyName: clean(c.companyName),
      email: clean(c.email)?.toLowerCase() ?? null, phone: clean(c.phone), archived: !!c.isArchived, isTest: isTest(name),
      billingStreet1: clean(b?.street1), billingStreet2: clean(b?.street2), billingCity: clean(b?.city),
      billingState: state(b?.province), billingZip: clean(b?.postalCode), createdAt: d(c.createdAt) ?? undefined,
    });
    bump("customers.full");
  }
  const refs = new Map<string, Any>();
  for (const r of [...quotes, ...jobs, ...invoices, ...requests, ...properties]) if (r.client?.id) refs.set(r.client.id, { ...refs.get(r.client.id), ...r.client });
  for (const [jid, c] of refs) {
    if (custId.has(jid)) continue;
    const name = clean(c.name) ?? "Unnamed";
    await upsertCustomer(jid, { displayName: name, email: clean(c.email)?.toLowerCase() ?? null, phone: clean(c.phone), isTest: isTest(name) });
    bump("customers.stub");
  }

  // ── Possible duplicates: same normalized name, email or phone. Flagged with a tag, never auto-merged.
  const all = await db.customer.findMany({ where: { isTest: false } });
  const byKey = new Map<string, Set<string>>();
  for (const c of all) {
    const keys = [`n:${c.displayName.toLowerCase().replace(/[^a-z]/g, "")}`];
    if (c.email) keys.push(`e:${c.email}`);
    if (c.phone) keys.push(`p:${c.phone.replace(/\D/g, "").slice(-10)}`);
    for (const k of keys) byKey.set(k, (byKey.get(k) ?? new Set()).add(c.id));
  }
  const dupIds = new Set<string>();
  for (const [, ids] of byKey) if (ids.size > 1) ids.forEach((i) => dupIds.add(i));
  for (const id of dupIds) {
    const c = all.find((x) => x.id === id)!;
    if (!c.tags.includes("possible-duplicate")) await db.customer.update({ where: { id }, data: { tags: [...c.tags, "possible-duplicate"] } });
  }
  stats["customers.possible_duplicates"] = dupIds.size;

  // ── Properties (from the properties sample plus job and request addresses)
  const propId = new Map<string, string>();
  const propSrc = new Map<string, Any>();
  for (const p of properties) propSrc.set(p.id, { ...p, clientId: p.client?.id });
  for (const r of [...jobs, ...requests]) if (r.property?.id && !propSrc.has(r.property.id)) propSrc.set(r.property.id, { ...r.property, clientId: r.client?.id });
  for (const [jid, p] of propSrc) {
    const customerId = custId.get(p.clientId);
    if (!customerId) continue;
    const a = p.address ?? {};
    const data = { customerId, name: clean(p.name), street1: clean(a.street1), street2: clean(a.street2), city: clean(a.city),
      state: state(a.province), zip: clean(a.postalCode), isBilling: !!p.isBillingAddress };
    const row = await db.property.upsert({ where: { jobberId: jid }, update: data, create: { ...data, jobberId: jid } });
    propId.set(jid, row.id);
    bump("properties");
  }

  // ── Price book
  for (const p of products) {
    const data = { name: clean(p.name) ?? "Unnamed", description: clean(p.description), category: p.category ?? "service",
      unit: unitFor(`${p.name} ${p.description ?? ""}`), price: money(p.defaultPrice), materialCost: money(p.internalCost), taxable: !!p.taxable, active: p.active !== false };
    await db.product.upsert({ where: { jobberId: p.id }, update: data, create: { ...data, jobberId: p.id } });
    bump("products");
  }

  // ── Sales pipeline: one opportunity per customer, placed by the furthest state of their quotes.
  const stages = Object.fromEntries((await db.pipelineStage.findMany()).map((s) => [`${s.pipeline}:${s.key}`, s.id]));
  const S = (k: string) => stages[`SALES:${k}`];
  const P = (k: string) => stages[`PRODUCTION:${k}`];
  const jobberSource = await db.leadSource.findUniqueOrThrow({ where: { name: "Jobber (imported, source unknown)" } });

  const quotesByClient = new Map<string, Any[]>();
  for (const q of quotes) quotesByClient.set(q.client.id, [...(quotesByClient.get(q.client.id) ?? []), q]);
  const oppByClient = new Map<string, string>();
  for (const [cjid, qs] of quotesByClient) {
    const customerId = custId.get(cjid)!;
    const won = qs.filter((q) => q.status === "converted" || q.status === "approved");
    const open = qs.filter((q) => q.status === "awaiting_response" || q.status === "changes_requested");
    const drafts = qs.filter((q) => q.status === "draft");
    let stage: string, value: number, enteredAt: Date | null, closedAt: Date | null = null, lostReason: string | null = null;
    const latest = (xs: Any[], f: string) => xs.map((q) => d(q[f]) ?? d(q.createdAt)!).sort((a, b) => +b - +a)[0];
    if (won.length) { stage = "closed_won"; value = won.reduce((s, q) => s + (q.total ?? 0), 0); closedAt = latest(won, "approvedAt"); enteredAt = closedAt; }
    else if (open.length) { stage = open.some((q) => q.clientHubViewedAt || q.status === "changes_requested") ? "follow_up" : "quote_presented";
      value = Math.max(...open.map((q) => q.total ?? 0)); enteredAt = latest(open, "sentAt"); }
    else if (drafts.length) { stage = "appt_ran"; value = Math.max(...drafts.map((q) => q.total ?? 0)); enteredAt = latest(drafts, "createdAt"); }
    else { stage = "closed_lost"; value = Math.max(...qs.map((q) => q.total ?? 0)); closedAt = latest(qs, "updatedAt"); enteredAt = closedAt;
      lostReason = "No response (quote auto-archived in Jobber)"; }
    const name = qs[0].client.name.replace(/\s+/g, " ").trim();
    const existing = await db.opportunity.findFirst({ where: { customerId, jobberRequestId: null } });
    const data = { title: `${name} project`, customerId, stageId: S(stage), stageEnteredAt: enteredAt ?? new Date(), value: money(value),
      leadSourceId: jobberSource.id, closedAt, lostReason, createdAt: d(qs.map((q) => q.createdAt).sort()[0]) ?? undefined };
    const opp = existing ? await db.opportunity.update({ where: { id: existing.id }, data }) : await db.opportunity.create({ data });
    oppByClient.set(cjid, opp.id);
    bump(`opportunities.${stage}`);
  }
  for (const r of requests) {
    if (oppByClient.has(r.client.id) || !custId.has(r.client.id)) continue;
    const data = { title: clean(r.title) ?? "Request", customerId: custId.get(r.client.id)!, propertyId: propId.get(r.property?.id) ?? null,
      stageId: S(r.isScheduled ? "appt_scheduled" : "new_lead"), stageEnteredAt: d(r.createdAt) ?? new Date(), leadSourceId: jobberSource.id, createdAt: d(r.createdAt) ?? undefined };
    await db.opportunity.upsert({ where: { jobberRequestId: r.id }, update: data, create: { ...data, jobberRequestId: r.id } });
    bump("opportunities.from_requests");
  }

  // ── Quotes (totals only; Jobber line items are not in the export yet)
  const QS: Record<string, string> = { awaiting_response: "sent", converted: "converted", approved: "approved", draft: "draft", archived: "archived", changes_requested: "changes_requested" };
  for (const q of quotes) {
    const status = q.status === "awaiting_response" && q.clientHubViewedAt ? "viewed" : QS[q.status] ?? q.status;
    const data = { number: Number(q.quoteNumber), title: clean(q.title), status, customerId: custId.get(q.client.id)!, opportunityId: oppByClient.get(q.client.id) ?? null,
      total: money(q.total), sentAt: d(q.sentAt), viewedAt: d(q.clientHubViewedAt), approvedAt: d(q.approvedAt), jobberUrl: q.jobberWebUri, createdAt: d(q.createdAt) ?? undefined };
    const row = await db.quote.upsert({ where: { jobberId: q.id }, update: data, create: { ...data, jobberId: q.id } });
    if (!(await db.quoteOption.count({ where: { quoteId: row.id } })))
      await db.quoteOption.create({ data: { quoteId: row.id, name: "Option A", selected: status === "converted" || status === "approved" } });
    bump("quotes");
  }

  // ── Jobs → production pipeline
  const JS: Record<string, string> = { archived: "closed_out", requires_invoicing: "payment_pending", action_required: "ready_to_schedule",
    unscheduled: "ready_to_schedule", upcoming: "scheduled", today: "in_progress", late: "in_progress", active: "in_progress" };
  const jobId = new Map<string, string>();
  for (const j of jobs) {
    const data = { number: Number(j.jobNumber), title: clean(j.title), customerId: custId.get(j.client.id)!, propertyId: propId.get(j.property?.id) ?? null,
      stageId: P(JS[j.status] ?? "newly_sold"), jobberStatus: j.status, contractValue: money(j.total), startAt: d(j.startAt), endAt: d(j.endAt),
      completedAt: d(j.completedAt), jobberUrl: j.jobberWebUri, createdAt: d(j.createdAt) ?? undefined, stageEnteredAt: d(j.updatedAt) ?? new Date() };
    const row = await db.job.upsert({ where: { jobberId: j.id }, update: data, create: { ...data, jobberId: j.id } });
    jobId.set(j.id, row.id);
    bump("jobs");
  }

  // ── Visits and crew
  for (const v of visits) {
    const data = { jobId: jobId.get(v.job?.id) ?? null, title: clean(v.title), status: v.status, allDay: !!v.allDay, startAt: d(v.startAt), endAt: d(v.endAt),
      completedAt: d(v.completedAt), completedBy: clean(v.completedBy), instructions: clean(v.instructions), clientConfirmed: !!v.clientConfirmed, createdAt: d(v.createdAt) ?? undefined };
    const row = await db.visit.upsert({ where: { jobberId: v.id }, update: data, create: { ...data, jobberId: v.id } });
    for (const u of v.assignedUsers ?? []) {
      const raw = clean(u.name) ?? "Unknown";
      const kind = /install/i.test(raw) ? "installer" : "staff";
      const name = raw.replace(/\s*\(?(pergola )?installer\)?/i, "").trim();
      const crew = await db.crewMember.upsert({ where: { name }, update: {}, create: { name, kind } });
      await db.visitAssignment.upsert({ where: { visitId_crewMemberId: { visitId: row.id, crewMemberId: crew.id } }, update: {}, create: { visitId: row.id, crewMemberId: crew.id } });
    }
    bump("visits");
  }

  // ── Invoices
  for (const i of invoices) {
    const status = i.status === "paid" && (i.balance ?? 0) > 0.01 ? "partial" : i.status === "voided" ? "void" : i.status;
    const data = { number: Number(i.invoiceNumber), subject: clean(i.subject), status, customerId: custId.get(i.client.id)!, total: money(i.total), paid: money(i.paid),
      balance: money(i.balance), issuedAt: d(i.issuedDate), dueAt: d(i.dueDate), jobberUrl: i.jobberWebUri, createdAt: d(i.createdAt) ?? undefined };
    await db.invoice.upsert({ where: { jobberId: i.id }, update: data, create: { ...data, jobberId: i.id } });
    bump("invoices");
    if (status === "partial") bump("invoices.paid_with_balance_fixed");
  }

  await db.auditLog.create({ data: { entity: "import", entityId: "jobber", action: "import", changes: stats } });
  console.table(stats);
}

main().finally(() => db.$disconnect());
