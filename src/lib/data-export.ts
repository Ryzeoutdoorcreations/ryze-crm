import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { profitRows, profitSelect } from "./reports";

/**
 * Data export for the CFO's scorecard (DearCFO readiness review, 2026-12-04): six plain tables, one row per record.
 *
 * Rules the CFO asked for, and that this file keeps:
 * - Column names are a contract. Never rename or reorder one; add new columns at the END of a table only.
 * - Permanent RyzeOS ids in the first column, the parent's id on each child row.
 * - Every record ever created, every time: Jobber-imported ones (from_jobber), test ones (is_test; training practice customers are left out), cancelled, voided,
 *   archived and merged ones all stay in, with their status, so they can be filtered the same way everywhere.
 * - Dates as 2026-12-03, date-times as 2026-12-03 14:30, both Arizona time (UTC-7 all year). Plain numbers, true/false.
 * - Line 1 is the column names; no title line, blank lines or total rows.
 */

export type Cell = string | number | boolean | null;
export type Table = { name: TableName; columns: readonly string[]; rows: Cell[][] };

export const TABLE_COLUMNS = {
  leads: ["id", "customer_id", "created_at", "source", "stage", "setter", "rep", "appointment_at", "appointment_outcome", "closed_at", "lost_reason", "is_test",
    "from_jobber"],
  quotes: ["id", "quote_number", "customer_id", "lead_id", "status", "subtotal", "discount", "tax", "total", "cost", "created_at", "sent_at", "approved_at",
    "contract_signed_at", "rep", "from_jobber", "is_test"],
  jobs: ["id", "job_number", "customer_id", "quote_id", "stage", "job_value", "created_at", "start_date", "end_date", "finished_at", "closed_out_at", "cancelled_at",
    "project_manager", "materials_cost", "crew_pay", "commission", "financing_fee", "profit", "from_jobber", "is_test"],
  invoices: ["id", "invoice_number", "customer_id", "customer_name", "job_id", "status", "total", "tax", "amount_paid", "balance", "issued_date", "due_date",
    "paid_date", "voided_at", "paid_by", "from_jobber", "is_test"],
  payments: ["id", "invoice_id", "customer_id", "received_date", "amount", "kind", "method", "reference", "from_jobber", "is_test"],
  customers: ["id", "name", "created_at", "lead_source", "city", "zip", "status", "is_test", "from_jobber"],
} as const;
export type TableName = keyof typeof TABLE_COLUMNS;
export const TABLE_NAMES = Object.keys(TABLE_COLUMNS) as TableName[];
export const isTableName = (s: string): s is TableName => s in TABLE_COLUMNS;

// ───────────── Formatting ─────────────

const AZ_OFFSET = 7 * 3_600_000;
/** 2026-12-03 14:30, Arizona time. */
export const azDateTime = (d: Date | null | undefined) => (d ? new Date(d.getTime() - AZ_OFFSET).toISOString().slice(0, 16).replace("T", " ") : null);
/** 2026-12-03, Arizona time. */
export const azDate = (d: Date | null | undefined) => (d ? new Date(d.getTime() - AZ_OFFSET).toISOString().slice(0, 10) : null);
const money = (v: { toString(): string } | number | null | undefined) => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100);

/** Payment methods as the CFO reads them: card / check / cash / ach / GoodLeap. */
export function methodLabel(m: string | null | undefined) {
  const k = (m ?? "").toLowerCase();
  return k === "goodleap" || k === "financing" ? "GoodLeap" : k || null;
}

/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading apostrophe; numbers never do. */
function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(t: Table) {
  return [t.columns.join(","), ...t.rows.map((r) => r.map(csvCell).join(","))].join("\r\n") + "\r\n";
}

// ───────────── Tables ─────────────

/** Training practice customers (More › Training) are made-up and removed when the run ends: never in the export. */
const NOT_PRACTICE: Prisma.CustomerWhereInput = { NOT: { isTest: true, tags: { has: "training" } } };

async function userNames() {
  const users = await db.user.findMany({ select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}

async function leads(): Promise<Cell[][]> {
  const opps = await db.opportunity.findMany({
    where: { customer: NOT_PRACTICE },
    orderBy: { createdAt: "asc" },
    select: { id: true, customerId: true, createdAt: true, closedAt: true, lostReason: true, jobberRequestId: true, stageEnteredAt: true,
      stage: { select: { name: true, isWon: true, isLost: true } }, leadSource: { select: { name: true } }, setter: { select: { name: true } }, owner: { select: { name: true } },
      customer: { select: { isTest: true, leadSource: { select: { name: true } } } },
      appointments: { where: { type: "sales" }, orderBy: { startAt: "desc" }, select: { startAt: true, status: true } } },
  });
  return opps.map((o) => {
    // The deal's latest sales appointment that wasn't cancelled; otherwise its latest one.
    const appt = o.appointments.find((a) => a.status !== "cancelled") ?? o.appointments[0] ?? null;
    const closed = o.closedAt ?? (o.stage.isWon || o.stage.isLost ? o.stageEnteredAt : null);
    return [o.id, o.customerId, azDateTime(o.createdAt), o.leadSource?.name ?? o.customer.leadSource?.name ?? null, o.stage.name, o.setter?.name ?? null, o.owner?.name ?? null,
      azDateTime(appt?.startAt), appt?.status ?? null, azDateTime(closed), o.lostReason, o.customer.isTest, !!o.jobberRequestId];
  });
}

async function quotes(): Promise<Cell[][]> {
  const [names, qs, sums] = await Promise.all([
    userNames(),
    db.quote.findMany({
      where: { customer: NOT_PRACTICE },
      orderBy: { number: "asc" },
      select: { id: true, number: true, customerId: true, opportunityId: true, status: true, total: true, discount: true, createdAt: true, sentAt: true, approvedAt: true,
        approvedOptionId: true, createdById: true, jobberId: true, jobberSalesperson: true, customer: { select: { isTest: true } },
        opportunity: { select: { owner: { select: { name: true } } } }, contract: { select: { signedAt: true, status: true } },
        options: { select: { id: true, selected: true } } },
    }),
    // Price and cost of each option's included (not optional) lines, added up in the database.
    db.$queryRaw<{ optionId: string; price: number; cost: number }[]>`
      SELECT "optionId", COALESCE(SUM("quantity" * "unitPrice"), 0)::float8 AS price, COALESCE(SUM("quantity" * "unitCost"), 0)::float8 AS cost
      FROM "QuoteLineItem" WHERE "isOptional" = false GROUP BY "optionId"`,
  ]);
  const byOption = new Map(sums.map((s) => [s.optionId, s]));
  return qs.map((q) => {
    // The option the customer approved; else the one marked chosen; else the largest (the one the quote total is worked from).
    const opt = q.options.find((o) => o.id === q.approvedOptionId) ?? q.options.find((o) => o.selected)
      ?? [...q.options].sort((a, b) => (byOption.get(b.id)?.price ?? 0) - (byOption.get(a.id)?.price ?? 0))[0];
    const cost = opt ? money(byOption.get(opt.id)?.cost ?? 0) : null;
    const total = money(q.total)!, discount = money(q.discount)!;
    const fromJobber = !!q.jobberId;
    const rep = q.opportunity?.owner?.name ?? (q.createdById ? names.get(q.createdById) : null) ?? q.jobberSalesperson ?? null;
    const signed = q.contract?.status === "signed" || q.contract?.status === "void" ? q.contract.signedAt : null;
    return [q.id, q.number, q.customerId, q.opportunityId, q.status, money(total + discount), discount, fromJobber ? null : 0, total, cost,
      azDateTime(q.createdAt), azDateTime(q.sentAt), azDateTime(q.approvedAt), azDateTime(signed), rep, fromJobber, q.customer.isTest];
  });
}

async function jobs(): Promise<Cell[][]> {
  const js = await db.job.findMany({
    where: { customer: NOT_PRACTICE },
    orderBy: { number: "asc" },
    select: { id: true, number: true, customerId: true, quoteId: true, contractValue: true, createdAt: true, startAt: true, endAt: true, completedAt: true,
      stageEnteredAt: true, jobberId: true, jobberStatus: true, stage: { select: { key: true, name: true } }, projectManager: { select: { name: true } }, customer: { select: { isTest: true } } },
  });
  // Cost and profit for every job with a signed contract, worked out exactly like Reports > Profit per job.
  const signed = await db.job.findMany({ where: { quote: { contract: { status: "signed" } } }, select: profitSelect });
  const profit = new Map((await profitRows(signed)).map((r) => [r.id, r]));
  return js.map((j) => {
    const p = profit.get(j.id);
    return [j.id, j.number, j.customerId, j.quoteId, j.stage?.name ?? j.jobberStatus ?? null, money(j.contractValue), azDateTime(j.createdAt),
      azDate(j.startAt), azDate(j.endAt), azDateTime(j.completedAt), j.stage?.key === "closed_out" ? azDateTime(j.stageEnteredAt) : null,
      j.stage?.key === "cancelled" ? azDateTime(j.stageEnteredAt) : null, j.projectManager?.name ?? null,
      p ? p.materials : null, p ? p.crewPay : null, p ? p.commission : null, p ? p.fee : null, p ? p.profit : null, !!j.jobberId, j.customer.isTest];
  });
}

async function invoices(): Promise<Cell[][]> {
  const inv = await db.invoice.findMany({
    where: { customer: NOT_PRACTICE },
    orderBy: { number: "asc" },
    select: { id: true, number: true, customerId: true, jobId: true, status: true, total: true, paid: true, balance: true, issuedAt: true, dueAt: true, voidedAt: true,
      updatedAt: true, jobberId: true, jobberAmounts: true, customer: { select: { displayName: true, isTest: true } },
      payments: { orderBy: { receivedAt: "asc" }, select: { amount: true, method: true, receivedAt: true } } },
  });
  return inv.map((i) => {
    const fromJobber = !!i.jobberId;
    const a = (i.jobberAmounts ?? {}) as { taxAmount?: unknown };
    const tax = fromJobber ? (a.taxAmount !== undefined && a.taxAmount !== null && !isNaN(Number(a.taxAmount)) ? money(Number(a.taxAmount)) : null) : 0;
    const positive = i.payments.filter((p) => Number(p.amount) > 0);
    const paidDate = i.status === "paid" ? positive.at(-1)?.receivedAt ?? null : null;
    const methods = [...new Set(positive.map((p) => methodLabel(p.method)).filter(Boolean))].join(" + ") || null;
    const status = i.voidedAt && i.status !== "void" ? "void" : i.status;
    return [i.id, i.number, i.customerId, i.customer.displayName, i.jobId, status, money(i.total), tax, money(i.paid), money(i.balance), azDate(i.issuedAt), azDate(i.dueAt),
      azDate(paidDate), azDateTime(i.voidedAt ?? (i.status === "void" ? i.updatedAt : null)), methods, fromJobber, i.customer.isTest];
  });
}

async function payments(): Promise<Cell[][]> {
  const ps = await db.payment.findMany({
    where: { invoice: { customer: NOT_PRACTICE } },
    orderBy: [{ receivedAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, invoiceId: true, receivedAt: true, amount: true, method: true, reference: true, jobberId: true, createdAt: true,
      invoice: { select: { customerId: true, kind: true, contractId: true, jobberId: true, customer: { select: { isTest: true } } } } },
  });
  // A deposit is the first payment on a contract's invoice (or any payment on a deposit invoice). Refunds are negative amounts.
  const firstOnInvoice = new Set<string>();
  const seen = new Set<string>();
  for (const p of ps) if (Number(p.amount) > 0 && !seen.has(p.invoiceId)) { seen.add(p.invoiceId); firstOnInvoice.add(p.id); }
  return ps.map((p) => {
    const amount = money(p.amount)!;
    const kind = amount < 0 ? "refund" : p.invoice.kind === "deposit" || (p.invoice.contractId && firstOnInvoice.has(p.id)) ? "deposit" : "payment";
    return [p.id, p.invoiceId, p.invoice.customerId, azDate(p.receivedAt), amount, kind, methodLabel(p.method), p.reference, !!(p.jobberId || p.invoice.jobberId), p.invoice.customer.isTest];
  });
}

async function customers(): Promise<Cell[][]> {
  const cs = await db.customer.findMany({
    where: NOT_PRACTICE,
    orderBy: { createdAt: "asc" },
    select: { id: true, displayName: true, createdAt: true, billingCity: true, billingZip: true, archived: true, mergedIntoId: true, isTest: true, jobberId: true,
      leadSource: { select: { name: true } }, properties: { select: { city: true, zip: true, isBilling: true }, orderBy: [{ isBilling: "desc" }, { createdAt: "asc" }], take: 1 } },
  });
  return cs.map((c) => {
    const addr = c.properties[0];
    const status = c.mergedIntoId ? "merged" : c.archived ? "archived" : "active";
    return [c.id, c.displayName, azDateTime(c.createdAt), c.leadSource?.name ?? null, c.billingCity ?? addr?.city ?? null, c.billingZip ?? addr?.zip ?? null, status, c.isTest, !!c.jobberId];
  });
}

const BUILDERS: Record<TableName, () => Promise<Cell[][]>> = { leads, quotes, jobs, invoices, payments, customers };

export async function exportTable(name: TableName): Promise<Table> {
  return { name, columns: TABLE_COLUMNS[name], rows: await BUILDERS[name]() };
}

export async function exportCounts() {
  const [leads, quotes, jobs, invoices, payments, customers] = await Promise.all([db.opportunity.count(), db.quote.count(), db.job.count(), db.invoice.count(),
    db.payment.count(), db.customer.count()]);
  return { leads, quotes, jobs, invoices, payments, customers } satisfies Record<TableName, number>;
}
