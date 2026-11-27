/**
 * Loads a Jobber export (the JSON files from the read-only export) into the CRM.
 *
 * The work is split into steps that can stop and resume at any record, because a web request on
 * Netlify only gets a few seconds. `runImport` processes records until its time budget runs out and
 * returns where it stopped; call it again with that cursor to continue. The command-line script
 * calls it once with no time limit.
 *
 * Safe to re-run: every record is upserted on its Jobber id.
 */
import { PrismaClient, PricingUnit, Prisma } from "@prisma/client";
import Papa from "papaparse";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const EXPORT_ENTITIES = ["clients", "properties", "requests", "quotes", "jobs", "visits", "invoices", "products_services"] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];
export type ExportData = Partial<Record<ExportEntity, Any[]>>;
export type Cursor = { step: number; offset: number };
export type Stats = Record<string, number>;

const TEST_NAMES = [/\btest\b/i, /butters mcbutters/i, /^ddl\b/i];
const isTest = (name: string) => TEST_NAMES.some((r) => r.test(name));
const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim() || null;
const STATES: Record<string, string> = { arizona: "AZ", texas: "TX", california: "CA", nevada: "NV", utah: "UT", "new mexico": "NM", colorado: "CO" };
const state = (s?: string | null) => { const c = clean(s); return c ? STATES[c.toLowerCase()] ?? c.toUpperCase().slice(0, 2) : null; };
const addr = (a?: Any | null) => {
  const street = clean(a?.street1);
  return street && street.toUpperCase() !== "TRUE" ? a : null; // Jobber has "TRUE" in some billing addresses
};
const d = (s?: string | null) => { const v = s ? new Date(s) : null; return v && !isNaN(+v) ? v : null; };
const money = (n?: number | null) => new Prisma.Decimal(n ?? 0);

function unitFor(name: string): PricingUnit {
  const n = name.toLowerCase();
  if (/sq\.? ?ft|square f|sqft|per sf\b/.test(n)) return "SQFT";
  if (/lin(ear)?\.? ?f(oo)?t|\blf\b|per foot/.test(n)) return "LINFT";
  if (/\bhour|\bhr\b/.test(n)) return "HOUR";
  return "EACH";
}

/** Checks an uploaded file and returns the export it holds, or throws a message a person can act on. */
export function parseExport(json: unknown): ExportData {
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("This file isn't a Jobber export. Use jobber-data.json.");
  const out: ExportData = {};
  for (const k of EXPORT_ENTITIES) {
    const v = (json as Any)[k];
    if (v === undefined) continue;
    if (!Array.isArray(v)) throw new Error(`"${k}" in this file should be a list.`);
    out[k] = v;
  }
  if (!Object.keys(out).length) throw new Error("This file has none of the Jobber lists (clients, quotes, jobs, …).");
  return out;
}

/** Jobber's API ids are base64 of "gid://Jobber/<Type>/<number>"; its CSV export uses the bare numbers. */
const gid = (type: string, n: string) => Buffer.from(`gid://Jobber/${type}/${n}`).toString("base64");
const first = (list?: string) => clean((list ?? "").split(/[,;]/)[0]);
const DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
/** Jobber writes CSV dates in the account's locale (this account uses day/month/year), so the order is detected per file. */
function dateReader(values: string[]) {
  const parts = values.map((v) => DATE.exec(clean(v) ?? "")).filter(Boolean) as RegExpExecArray[];
  const monthFirst = !parts.some((m) => Number(m[1]) > 12) && parts.some((m) => Number(m[2]) > 12);
  return (v?: string) => {
    const m = DATE.exec(clean(v) ?? "");
    if (!m) return null;
    const [day, month] = monthFirst ? [m[2], m[1]] : [m[1], m[2]];
    if (Number(month) > 12 || Number(day) > 31) return null;
    return `${m[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T12:00:00Z`;
  };
}

/**
 * Reads one file of Jobber's client export (Clients > More actions > Export to CSV; large accounts get
 * several "Jobber Clients N of M.csv" files). Returns client records in the same shape as the API export,
 * plus tags, lead source and the service property, so both sources merge on the same Jobber ids.
 */
export function parseClientsCsv(text: string): ExportData {
  const { data, errors } = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: true });
  if (errors.length && !data.length) throw new Error("This CSV couldn't be read.");
  if (!data.length || !("J-ID" in data[0]) || !("Display Name" in data[0])) throw new Error("This CSV isn't a Jobber client export (it needs the J-ID and Display Name columns).");
  const createdDate = dateReader(data.map((r) => r["Created Date"]));
  const clients = data.filter((r) => clean(r["J-ID"])).map((r) => {
    const [clientNo, propertyNo] = r["J-ID"].trim().split("_");
    const id = gid("Client", clientNo);
    const service = clean(r["Service Street 1"]) ? {
      id: gid("Property", propertyNo ?? clientNo), name: clean(r["Service Property Name"]),
      address: { street1: r["Service Street 1"], street2: r["Service Street 2"], city: r["Service City"], province: r["Service State"], postalCode: r["Service Zip code"] },
    } : null;
    return {
      id, name: clean(r["Display Name"]), firstName: clean(r["First Name"]), lastName: clean(r["Last Name"]), companyName: clean(r["Company Name"]),
      email: first(r["E-mails"]), phone: first(r["Main Phone #s"]) ?? first(r["Mobile Phone #s"]) ?? first(r["Home Phone #s"]) ?? first(r["Work Phone #s"]),
      isArchived: r["Archived"] === "true", createdAt: createdDate(r["Created Date"]),
      billingAddress: { street1: r["Billing Street 1"], street2: r["Billing Street 2"], city: r["Billing City"], province: r["Billing State"], postalCode: r["Billing Zip code"] },
      tags: (r["Tags"] ?? "").split(",").map((t) => clean(t)).filter(Boolean),
      leadSource: clean(r["CFS[Lead Source]"]) ?? clean(r["Lead Source"]),
      serviceProperty: service,
    };
  });
  return { clients };
}

/** Jobber lead-source wording mapped to the CRM's sources; anything else is added as its own source. */
const SOURCE_ALIASES: Record<string, string> = { event: "Events", events: "Events", referral: "Referral", website: "Website" };
const channelFor = (name: string) => {
  const n = name.toLowerCase();
  return /event|show|fair/.test(n) ? "events" : /facebook|instagram|meta/.test(n) ? "meta" : /google/.test(n) ? "google"
    : /referr/.test(n) ? "referral" : /web/.test(n) ? "web" : "other";
};

/** Lookups from Jobber id to CRM id, rebuilt from the database at the start of each request. */
async function lookups(db: PrismaClient) {
  const pairs = async (rows: Promise<{ id: string; jobberId: string | null }[]>) =>
    new Map((await rows).filter((r) => r.jobberId).map((r) => [r.jobberId!, r.id]));
  const custRows = await db.customer.findMany({ where: { jobberId: { not: null } }, select: { id: true, jobberId: true, leadSourceId: true } });
  const custLead = new Map(custRows.filter((c) => c.leadSourceId).map((c) => [c.jobberId!, c.leadSourceId!]));
  const sources = new Map((await db.leadSource.findMany()).map((s) => [s.name.toLowerCase(), s.id]));
  const [cust, prop, job] = await Promise.all([
    pairs(Promise.resolve(custRows)),
    pairs(db.property.findMany({ where: { jobberId: { not: null } }, select: { id: true, jobberId: true } })),
    pairs(db.job.findMany({ where: { jobberId: { not: null } }, select: { id: true, jobberId: true } })),
  ]);
  const stages = Object.fromEntries((await db.pipelineStage.findMany()).map((s) => [`${s.pipeline}:${s.key}`, s.id]));
  const jobberSource = await db.leadSource.findUniqueOrThrow({ where: { name: "Jobber (imported, source unknown)" } });
  // Opportunity per Jobber client: the one built from their quotes (not tied to a request).
  const opps = await db.opportunity.findMany({ where: { jobberRequestId: null, customer: { jobberId: { not: null } } }, select: { id: true, customer: { select: { jobberId: true } } } });
  const opp = new Map(opps.map((o) => [o.customer.jobberId!, o.id]));
  return { cust, custLead, sources, prop, job, opp, stages, jobberSourceId: jobberSource.id };
}
type Lookups = Awaited<ReturnType<typeof lookups>>;

/** Lists derived from the export, in a fixed order so a cursor offset means the same record every time. */
function derived(data: ExportData) {
  const { clients = [], properties = [], requests = [], quotes = [], jobs = [], invoices = [] } = data;
  const clientIds = new Set(clients.map((c) => c.id));
  const refs = new Map<string, Any>();
  for (const r of [...quotes, ...jobs, ...invoices, ...requests, ...properties])
    if (r.client?.id && !clientIds.has(r.client.id)) refs.set(r.client.id, { ...refs.get(r.client.id), ...r.client });
  const propSrc = new Map<string, Any>();
  for (const p of properties) propSrc.set(p.id, { ...p, clientId: p.client?.id });
  for (const r of [...jobs, ...requests]) if (r.property?.id && !propSrc.has(r.property.id)) propSrc.set(r.property.id, { ...r.property, clientId: r.client?.id });
  for (const c of clients) if (c.serviceProperty && !propSrc.has(c.serviceProperty.id)) propSrc.set(c.serviceProperty.id, { ...c.serviceProperty, clientId: c.id });
  const quotesByClient = new Map<string, Any[]>();
  for (const q of quotes) if (q.client?.id) quotesByClient.set(q.client.id, [...(quotesByClient.get(q.client.id) ?? []), q]);
  return { stubs: [...refs.entries()], props: [...propSrc.entries()], quoteGroups: [...quotesByClient.entries()] };
}

type Ctx = { db: PrismaClient; L: Lookups; bump: (k: string, n?: number) => void };
type Step = { name: string; items: (data: ExportData, dv: ReturnType<typeof derived>) => unknown[]; run: (ctx: Ctx, item: any) => Promise<void> }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function upsertCustomer(ctx: Ctx, jobberId: string, data: Prisma.CustomerCreateInput) {
  const c = await ctx.db.customer.upsert({ where: { jobberId }, update: data, create: { ...data, jobberId } });
  ctx.L.cust.set(jobberId, c.id);
}

async function sourceId(ctx: Ctx, raw: string) {
  const name = SOURCE_ALIASES[raw.toLowerCase()] ?? raw;
  const hit = ctx.L.sources.get(name.toLowerCase());
  if (hit) return hit;
  const row = await ctx.db.leadSource.upsert({ where: { name }, update: {}, create: { name, channel: channelFor(name) } });
  ctx.L.sources.set(name.toLowerCase(), row.id);
  return row.id;
}

const STEPS: Step[] = [
  { name: "Customers", items: (x) => x.clients ?? [], run: async (ctx, c: Any) => {
    const b = addr(c.billingAddress);
    const name = clean(c.name) ?? "Unnamed";
    await upsertCustomer(ctx, c.id, {
      displayName: name, firstName: clean(c.firstName), lastName: clean(c.lastName), companyName: clean(c.companyName),
      email: clean(c.email)?.toLowerCase() ?? null, phone: clean(c.phone), archived: !!c.isArchived, isTest: isTest(name),
      billingStreet1: clean(b?.street1), billingStreet2: clean(b?.street2), billingCity: clean(b?.city),
      billingState: state(b?.province), billingZip: clean(b?.postalCode), createdAt: d(c.createdAt) ?? undefined,
      // Only the CSV export has tags and lead source; leave them alone when importing the API export.
      ...(Array.isArray(c.tags) ? { tags: c.tags } : {}),
    });
    const sourceName = clean(c.leadSource);
    if (sourceName) {
      const leadSourceId = await sourceId(ctx, sourceName);
      const customerId = ctx.L.cust.get(c.id)!;
      await ctx.db.customer.update({ where: { id: customerId }, data: { leadSourceId } });
      ctx.L.custLead.set(c.id, leadSourceId);
      // Deals imported before the source was known pick it up now.
      await ctx.db.opportunity.updateMany({ where: { customerId, leadSourceId: ctx.L.jobberSourceId }, data: { leadSourceId } });
      ctx.bump("customers.with_lead_source");
    }
    ctx.bump("customers.full");
  } },
  // Customers only referenced by a quote, job, invoice or request (the client list is a sample until the full CSV arrives).
  { name: "Other customers", items: (_x, dv) => dv.stubs, run: async (ctx, [jid, c]: [string, Any]) => {
    // Don't overwrite a full record (from this or an earlier import) with the thinner copy found on a quote or job.
    if (ctx.L.cust.has(jid)) return;
    const name = clean(c.name) ?? "Unnamed";
    await upsertCustomer(ctx, jid, { displayName: name, email: clean(c.email)?.toLowerCase() ?? null, phone: clean(c.phone), isTest: isTest(name) });
    ctx.bump("customers.stub");
  } },
  // Possible duplicates: same normalized name, email or phone. Flagged with a tag, never auto-merged.
  { name: "Duplicate check", items: () => [null], run: async (ctx) => {
    const all = await ctx.db.customer.findMany({ where: { isTest: false }, select: { id: true, displayName: true, email: true, phone: true, tags: true } });
    const byKey = new Map<string, Set<string>>();
    for (const c of all) {
      const keys = [`n:${c.displayName.toLowerCase().replace(/[^a-z]/g, "")}`];
      if (c.email) keys.push(`e:${c.email}`);
      if (c.phone) keys.push(`p:${c.phone.replace(/\D/g, "").slice(-10)}`);
      for (const k of keys) byKey.set(k, (byKey.get(k) ?? new Set()).add(c.id));
    }
    const dupIds = new Set<string>();
    for (const [, ids] of byKey) if (ids.size > 1) ids.forEach((i) => dupIds.add(i));
    const toTag = all.filter((c) => dupIds.has(c.id) && !c.tags.includes("possible-duplicate")).map((c) => c.id);
    if (toTag.length) await ctx.db.customer.updateMany({ where: { id: { in: toTag } }, data: { tags: { push: "possible-duplicate" } } });
    ctx.bump("customers.possible_duplicates", dupIds.size);
  } },
  { name: "Properties", items: (_x, dv) => dv.props, run: async (ctx, [jid, p]: [string, Any]) => {
    const customerId = ctx.L.cust.get(p.clientId);
    if (!customerId) return;
    const a = p.address ?? {};
    const data = { customerId, name: clean(p.name), street1: clean(a.street1), street2: clean(a.street2), city: clean(a.city),
      state: state(a.province), zip: clean(a.postalCode), isBilling: !!p.isBillingAddress };
    const row = await ctx.db.property.upsert({ where: { jobberId: jid }, update: data, create: { ...data, jobberId: jid } });
    ctx.L.prop.set(jid, row.id);
    ctx.bump("properties");
  } },
  { name: "Price book", items: (x) => x.products_services ?? [], run: async (ctx, p: Any) => {
    const data = { name: clean(p.name) ?? "Unnamed", description: clean(p.description), category: p.category ?? "service",
      unit: unitFor(`${p.name} ${p.description ?? ""}`), price: money(p.defaultPrice), materialCost: money(p.internalCost), taxable: !!p.taxable, active: p.active !== false };
    await ctx.db.product.upsert({ where: { jobberId: p.id }, update: data, create: { ...data, jobberId: p.id } });
    ctx.bump("products");
  } },
  // Sales pipeline: one opportunity per customer, placed by the furthest state of their quotes.
  { name: "Sales pipeline", items: (_x, dv) => dv.quoteGroups, run: async (ctx, [cjid, qs]: [string, Any[]]) => {
    const customerId = ctx.L.cust.get(cjid);
    if (!customerId) return;
    const S = (k: string) => ctx.L.stages[`SALES:${k}`];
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
    const name = (clean(qs[0].client?.name) ?? "Customer");
    const existing = ctx.L.opp.get(cjid);
    const data = { title: `${name} project`, customerId, stageId: S(stage), stageEnteredAt: enteredAt ?? new Date(), value: money(value),
      leadSourceId: ctx.L.custLead.get(cjid) ?? ctx.L.jobberSourceId, closedAt, lostReason, createdAt: d(qs.map((q) => q.createdAt).sort()[0]) ?? undefined };
    const opp = existing ? await ctx.db.opportunity.update({ where: { id: existing }, data }) : await ctx.db.opportunity.create({ data });
    ctx.L.opp.set(cjid, opp.id);
    ctx.bump(`opportunities.${stage}`);
  } },
  { name: "Requests", items: (x) => x.requests ?? [], run: async (ctx, r: Any) => {
    if (ctx.L.opp.has(r.client?.id) || !ctx.L.cust.has(r.client?.id)) return;
    const S = (k: string) => ctx.L.stages[`SALES:${k}`];
    const data = { title: clean(r.title) ?? "Request", customerId: ctx.L.cust.get(r.client.id)!, propertyId: ctx.L.prop.get(r.property?.id) ?? null,
      stageId: S(r.isScheduled ? "appt_scheduled" : "new_lead"), stageEnteredAt: d(r.createdAt) ?? new Date(), leadSourceId: ctx.L.custLead.get(r.client.id) ?? ctx.L.jobberSourceId, createdAt: d(r.createdAt) ?? undefined };
    await ctx.db.opportunity.upsert({ where: { jobberRequestId: r.id }, update: data, create: { ...data, jobberRequestId: r.id } });
    ctx.bump("opportunities.from_requests");
  } },
  // Quotes: totals only, because Jobber line items are not in the export yet.
  { name: "Quotes", items: (x) => x.quotes ?? [], run: async (ctx, q: Any) => {
    const customerId = ctx.L.cust.get(q.client?.id);
    if (!customerId) return;
    const QS: Record<string, string> = { awaiting_response: "sent", converted: "converted", approved: "approved", draft: "draft", archived: "archived", changes_requested: "changes_requested" };
    const status = q.status === "awaiting_response" && q.clientHubViewedAt ? "viewed" : QS[q.status] ?? q.status;
    const data = { number: Number(q.quoteNumber), title: clean(q.title), status, customerId, opportunityId: ctx.L.opp.get(q.client.id) ?? null,
      total: money(q.total), sentAt: d(q.sentAt), viewedAt: d(q.clientHubViewedAt), approvedAt: d(q.approvedAt), jobberUrl: q.jobberWebUri, createdAt: d(q.createdAt) ?? undefined };
    const row = await ctx.db.quote.upsert({ where: { jobberId: q.id }, update: data, create: { ...data, jobberId: q.id } });
    if (!(await ctx.db.quoteOption.count({ where: { quoteId: row.id } })))
      await ctx.db.quoteOption.create({ data: { quoteId: row.id, name: "Option A", selected: status === "converted" || status === "approved" } });
    ctx.bump("quotes");
  } },
  // Jobs go to the production pipeline.
  { name: "Jobs", items: (x) => x.jobs ?? [], run: async (ctx, j: Any) => {
    const customerId = ctx.L.cust.get(j.client?.id);
    if (!customerId) return;
    const JS: Record<string, string> = { archived: "closed_out", requires_invoicing: "payment_pending", action_required: "ready_to_schedule",
      unscheduled: "ready_to_schedule", upcoming: "scheduled", today: "in_progress", late: "in_progress", active: "in_progress" };
    const data = { number: Number(j.jobNumber), title: clean(j.title), customerId, propertyId: ctx.L.prop.get(j.property?.id) ?? null,
      stageId: ctx.L.stages[`PRODUCTION:${JS[j.status] ?? "newly_sold"}`], jobberStatus: j.status, contractValue: money(j.total), startAt: d(j.startAt), endAt: d(j.endAt),
      completedAt: d(j.completedAt), jobberUrl: j.jobberWebUri, createdAt: d(j.createdAt) ?? undefined, stageEnteredAt: d(j.updatedAt) ?? new Date() };
    const row = await ctx.db.job.upsert({ where: { jobberId: j.id }, update: data, create: { ...data, jobberId: j.id } });
    ctx.L.job.set(j.id, row.id);
    ctx.bump("jobs");
  } },
  { name: "Visits and crew", items: (x) => x.visits ?? [], run: async (ctx, v: Any) => {
    const data = { jobId: ctx.L.job.get(v.job?.id) ?? null, title: clean(v.title), status: v.status, allDay: !!v.allDay, startAt: d(v.startAt), endAt: d(v.endAt),
      completedAt: d(v.completedAt), completedBy: clean(v.completedBy), instructions: clean(v.instructions), clientConfirmed: !!v.clientConfirmed, createdAt: d(v.createdAt) ?? undefined };
    const row = await ctx.db.visit.upsert({ where: { jobberId: v.id }, update: data, create: { ...data, jobberId: v.id } });
    for (const u of v.assignedUsers ?? []) {
      const raw = clean(u.name) ?? "Unknown";
      const kind = /install/i.test(raw) ? "installer" : "staff";
      const name = raw.replace(/\s*\(?(pergola )?installer\)?/i, "").trim();
      const crew = await ctx.db.crewMember.upsert({ where: { name }, update: {}, create: { name, kind } });
      await ctx.db.visitAssignment.upsert({ where: { visitId_crewMemberId: { visitId: row.id, crewMemberId: crew.id } }, update: {}, create: { visitId: row.id, crewMemberId: crew.id } });
    }
    ctx.bump("visits");
  } },
  { name: "Invoices", items: (x) => x.invoices ?? [], run: async (ctx, i: Any) => {
    const customerId = ctx.L.cust.get(i.client?.id);
    if (!customerId) return;
    // Jobber marks deposits as "paid" while a balance remains; that is a partial payment.
    const status = i.status === "paid" && (i.balance ?? 0) > 0.01 ? "partial" : i.status === "voided" ? "void" : i.status;
    const data = { number: Number(i.invoiceNumber), subject: clean(i.subject), status, customerId, total: money(i.total), paid: money(i.paid),
      balance: money(i.balance), issuedAt: d(i.issuedDate), dueAt: d(i.dueDate), jobberUrl: i.jobberWebUri, createdAt: d(i.createdAt) ?? undefined };
    await ctx.db.invoice.upsert({ where: { jobberId: i.id }, update: data, create: { ...data, jobberId: i.id } });
    ctx.bump("invoices");
    if (status === "partial") ctx.bump("invoices.paid_with_balance_fixed");
  } },
];

export const STEP_NAMES = STEPS.map((s) => s.name);

export type Progress = { cursor: Cursor; done: boolean; stats: Stats; stepName: string; stepTotal: number; overall: number };

/**
 * Processes records from `cursor` until `budgetMs` has passed (Infinity = run to the end).
 * Returns the cursor to resume from, the running stats, and an overall 0–1 progress figure.
 */
export async function runImport(db: PrismaClient, data: ExportData, cursor: Cursor, stats: Stats = {}, budgetMs = Infinity): Promise<Progress> {
  const started = Date.now();
  const L = await lookups(db);
  const dv = derived(data);
  const ctx: Ctx = { db, L, bump: (k, n = 1) => { stats[k] = (stats[k] ?? 0) + n; } };
  const sizes = STEPS.map((s) => s.items(data, dv).length);
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  let { step, offset } = cursor;
  while (step < STEPS.length) {
    const items = STEPS[step].items(data, dv);
    while (offset < items.length) {
      if (Date.now() - started > budgetMs) {
        const doneSoFar = sizes.slice(0, step).reduce((a, b) => a + b, 0) + offset;
        return { cursor: { step, offset }, done: false, stats, stepName: STEPS[step].name, stepTotal: items.length, overall: doneSoFar / total };
      }
      await STEPS[step].run(ctx, items[offset]);
      offset++;
    }
    step++;
    offset = 0;
  }
  return { cursor: { step, offset }, done: true, stats, stepName: "Done", stepTotal: 0, overall: 1 };
}
