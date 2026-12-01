/**
 * Warranty & service (David 2026-11-29).
 *  - Warranty lengths per product category, editable in Settings > Warranty. The warranty starts when the job is completed.
 *  - A service call is a warranty claim or a paid repair on a finished project. Its work sits on its own job in the
 *    Service Calls production column (the old Repairs column), so visits, the calendar, crew work orders, photos and
 *    invoices all work as they do for any job.
 *  - Not covered: a $100 assessment fee, plus labor and materials.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export type LengthUnit = "days" | "months" | "years" | "lifetime";
export type WarrantyTerm = { key: string; label: string; amount: number; unit: LengthUnit; keywords: string };
export type WarrantyConfig = { terms: WarrantyTerm[]; exclusions: string; assessmentFee: number };

export const UNITS: Record<LengthUnit, string> = { days: "days", months: "months", years: "years", lifetime: "Lifetime" };

/** David's list. Order matters: a line takes the first category whose words it contains, so the broad "Hardscape" goes last. */
export const DEFAULT_WARRANTY: WarrantyConfig = {
  terms: [
    { key: "pavers", label: "Pavers (labor and material)", amount: 0, unit: "lifetime", keywords: "paver" },
    { key: "turf", label: "Turf (labor and material)", amount: 20, unit: "years", keywords: "turf, putting green, artificial grass, synthetic grass" },
    { key: "kitchen", label: "Outdoor kitchens", amount: 10, unit: "years", keywords: "kitchen, bbq, grill, island" },
    { key: "pergola", label: "Pergolas", amount: 10, unit: "years", keywords: "pergola, ramada, patio cover, alumawood, shade" },
    { key: "lighting", label: "Outdoor lighting", amount: 5, unit: "years", keywords: "light" },
    { key: "plants", label: "Trees and bushes", amount: 30, unit: "days", keywords: "tree, bush, shrub, plant, palm, cactus" },
    { key: "hardscape", label: "Hardscape (walls, steps, fire pits, concrete)", amount: 0, unit: "lifetime",
      keywords: "hardscape, wall, step, fire pit, firepit, fire feature, concrete, flagstone, travertine, curb, border, seat, column, pillar, water feature" },
  ],
  exclusions: "Weeds or grass growing through any product are not covered.",
  assessmentFee: 100,
};

const KEY = "warranty.config";

export async function warrantyConfig(): Promise<WarrantyConfig> {
  const v = (await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<WarrantyConfig> | undefined;
  return {
    terms: Array.isArray(v?.terms) && v.terms.length ? v.terms : DEFAULT_WARRANTY.terms,
    exclusions: typeof v?.exclusions === "string" ? v.exclusions : DEFAULT_WARRANTY.exclusions,
    assessmentFee: typeof v?.assessmentFee === "number" ? v.assessmentFee : DEFAULT_WARRANTY.assessmentFee,
  };
}
export async function saveWarrantyConfig(value: WarrantyConfig) {
  await db.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

export const lengthLabel = (t: Pick<WarrantyTerm, "amount" | "unit">) =>
  t.unit === "lifetime" ? "Lifetime" : `${t.amount} ${t.amount === 1 ? t.unit.replace(/s$/, "") : t.unit}`;

/** The last day of cover, or null for lifetime. */
export function coverEnds(start: Date, t: Pick<WarrantyTerm, "amount" | "unit">): Date | null {
  if (t.unit === "lifetime") return null;
  const d = new Date(start);
  if (t.unit === "days") d.setUTCDate(d.getUTCDate() + t.amount);
  if (t.unit === "months") d.setUTCMonth(d.getUTCMonth() + t.amount);
  if (t.unit === "years") d.setUTCFullYear(d.getUTCFullYear() + t.amount);
  return d;
}

const words = (t: WarrantyTerm) => t.keywords.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
export function categoryFor(text: string, terms: WarrantyTerm[]) {
  const s = text.toLowerCase();
  return terms.find((t) => words(t).some((w) => s.includes(w))) ?? null;
}

export type Coverage = { key: string; label: string; length: string; endsAt: Date | null; covered: boolean; items: string[] };

/** When the warranty started: the day the job was completed (moved to Completed/Payment Pending), else when it was Closed Out. */
export function warrantyStart(job: { completedAt: Date | null; stageEnteredAt: Date; stage?: { key: string } | null }) {
  return job.completedAt ?? (job.stage?.key === "closed_out" ? job.stageEnteredAt : null);
}

/**
 * What's on a finished job, by warranty category. Lines come from the job's quote, or for Jobber jobs (which have no
 * quote link) the customer's won quote with the same title. With no lines at all, the job title is used.
 */
export async function jobCoverage(jobId: string, cfg?: WarrantyConfig) {
  const c = cfg ?? (await warrantyConfig());
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { id: true, title: true, customerId: true, quoteId: true,
    completedAt: true, stageEnteredAt: true, stage: { select: { key: true } } } });
  const start = warrantyStart(job);
  let quoteId = job.quoteId;
  if (!quoteId && job.title) {
    quoteId = (await db.quote.findFirst({ where: { customerId: job.customerId, title: job.title, status: { in: ["approved", "converted"] } },
      orderBy: { updatedAt: "desc" }, select: { id: true } }))?.id ?? null;
  }
  let lines: string[] = [];
  if (quoteId) {
    const q = await db.quote.findUnique({ where: { id: quoteId }, select: { approvedOptionId: true,
      options: { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, select: { name: true, section: true } } } } } });
    const opt = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
    lines = opt?.lineItems.map((l) => [l.section, l.name].filter(Boolean).join(": ")) ?? [];
  }
  if (!lines.length && job.title) lines = [job.title];
  const byKey = new Map<string, Coverage>();
  for (const line of lines) {
    const t = categoryFor(line, c.terms);
    if (!t) continue;
    const ends = start ? coverEnds(start, t) : null;
    const row = byKey.get(t.key) ?? { key: t.key, label: t.label, length: lengthLabel(t), endsAt: ends, covered: !!start && (!ends || ends > new Date()), items: [] };
    row.items.push(line.replace(/^[^:]+: /, ""));
    byKey.set(t.key, row);
  }
  return { start, rows: c.terms.filter((t) => byKey.has(t.key)).map((t) => byKey.get(t.key)!) };
}

/** Is this category under warranty on a job that finished on `start`? */
export function checkCategory(start: Date | null, key: string | null, terms: WarrantyTerm[]) {
  const t = terms.find((x) => x.key === key);
  if (!t) return { term: null, endsAt: null, covered: null as boolean | null };
  if (!start) return { term: t, endsAt: null, covered: null };
  const endsAt = coverEnds(start, t);
  return { term: t, endsAt, covered: !endsAt || endsAt > new Date() };
}

export const COVERAGE = { check: "Needs a look", warranty: "Warranty (no charge)", billable: "Not covered (billable)" } as const;
export const REPORTED_VIA = { call: "Phone call", text: "Text", email: "Email", in_person: "In person", crew: "Crew noticed it", portal: "Customer portal" } as const;
export const SERVICE_STATUS = { open: "Open", done: "Fixed", cancelled: "Cancelled" } as const;

/** Where a call is: done / cancelled, or open and either booked or still needing a visit. */
export function serviceState(c: { status: string; job: { visits: { startAt: Date | null; completedAt: Date | null }[] } }) {
  if (c.status === "done") return { label: "Fixed", dot: "green" as const };
  if (c.status === "cancelled") return { label: "Cancelled", dot: "gray" as const };
  const next = c.job.visits.filter((v) => v.startAt && !v.completedAt).sort((a, b) => +a.startAt! - +b.startAt!)[0];
  if (next) return { label: "Scheduled", dot: "blue" as const, at: next.startAt };
  return { label: "To schedule", dot: "amber" as const };
}

export const openNeedsVisit: Prisma.ServiceCallWhereInput = { status: "open", job: { visits: { none: { startAt: { not: null }, completedAt: null } } } };
export const openScheduled: Prisma.ServiceCallWhereInput = { status: "open", job: { visits: { some: { startAt: { not: null }, completedAt: null } } } };

export async function nextServiceNumber() {
  return ((await db.serviceCall.aggregate({ _max: { number: true } }))._max.number ?? 0) + 1;
}
