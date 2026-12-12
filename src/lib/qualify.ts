/**
 * Lead qualifying and the no-sale check-in (David, 2026-12-05).
 * - Lead forms (Book New Lead, Event sign-up, the customer page) ask: timeline, estimated budget, can both decision makers
 *   be there, plus project type, homeowner and cash or financing. Stored on the deal (Opportunity.qual*).
 * - A lead is "Qualified" when it's 0-6 months out, gave a budget and both decision makers can be there, so setters book it first.
 * - After a sales appointment runs without a sale, the rep answers a quick check-in (NoSaleReport): were both decision
 *   makers there, the objection, is a follow-up scheduled (makes a task), price quoted and how likely it still closes.
 * No database here, so client components can use it too.
 */

export const TIMELINES = { "0_3": "0–3 months", "3_6": "3–6 months", later: "Longer" } as const;
export type Timeline = keyof typeof TIMELINES;

export const PROJECT_TYPES = ["Turf", "Pavers", "Pergola", "BBQ island", "Fire pit", "Block wall", "Landscaping"] as const;

export const FINANCING = { cash: "Cash", financing: "Financing", unsure: "Not sure" } as const;
export type Financing = keyof typeof FINANCING;

export const OBJECTIONS = {
  price: "Price too high",
  shopping: "Getting other quotes",
  partner: "Needs to talk to spouse / partner",
  timing: "Not ready yet / timing",
  financing: "Financing didn't work",
  think: "Wants to think it over",
  hoa: "Needs HOA approval",
  other: "Other",
} as const;
export type Objection = keyof typeof OBJECTIONS;

export const LIKELIHOOD = { 1: "Not happening", 2: "Unlikely", 3: "Maybe", 4: "Likely", 5: "Very likely" } as const;

export type Qualifying = {
  qualTimeline?: string | null; qualBudget?: number | null; qualDecisionMakers?: boolean | null;
  qualProjects?: string[]; qualHomeowner?: boolean | null; qualFinancing?: string | null;
};

/** Qualifying as read from the database (budget is a Decimal there). */
export type QualRead = Omit<Qualifying, "qualBudget"> & { qualBudget?: unknown };

/** 0-6 months, a budget, and both decision makers can be there. */
export function isQualified(o: { qualTimeline?: string | null; qualBudget?: unknown; qualDecisionMakers?: boolean | null }) {
  return (o.qualTimeline === "0_3" || o.qualTimeline === "3_6") && Number(o.qualBudget ?? 0) > 0 && o.qualDecisionMakers === true;
}

/** Anything asked yet? */
export const hasQualifying = (o: QualRead) =>
  !!(o.qualTimeline || o.qualBudget != null || o.qualDecisionMakers != null || o.qualProjects?.length || o.qualHomeowner != null || o.qualFinancing);

const yesNo = (v: FormDataEntryValue | null) => (v === "yes" ? true : v === "no" ? false : undefined);

/** "$25,000", "25k", "25000" → 25000. Blank or junk → undefined. */
export function parseMoney(raw: string): number | undefined {
  const s = raw.trim().toLowerCase().replace(/[$,\s]/g, "");
  if (!s) return undefined;
  const m = s.match(/^(\d+(?:\.\d+)?)(k)?$/);
  if (!m) return undefined;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) && n > 0 && n < 100_000_000 ? Math.round(n * 100) / 100 : undefined;
}

/**
 * The qualifying answers on a lead form. Only what was answered is returned, so saving a form that leaves a
 * question blank never wipes an earlier answer. `clear` (the customer page edit form) sends blanks as null.
 */
export function qualifyingFromForm(f: FormData, opts: { clear?: boolean } = {}): Qualifying {
  const out: Qualifying = {};
  const blank = opts.clear ? null : undefined;
  const t = String(f.get("qualTimeline") ?? "");
  const tl = t in TIMELINES ? t : blank;
  if (tl !== undefined) out.qualTimeline = tl;
  const b = parseMoney(String(f.get("qualBudget") ?? ""));
  if (b !== undefined) out.qualBudget = b; else if (opts.clear) out.qualBudget = null;
  const dm = yesNo(f.get("qualDecisionMakers"));
  if (dm !== undefined) out.qualDecisionMakers = dm; else if (opts.clear) out.qualDecisionMakers = null;
  const projects = f.getAll("qualProjects").map(String).filter((p) => (PROJECT_TYPES as readonly string[]).includes(p));
  if (projects.length || opts.clear) out.qualProjects = projects;
  const h = yesNo(f.get("qualHomeowner"));
  if (h !== undefined) out.qualHomeowner = h; else if (opts.clear) out.qualHomeowner = null;
  const fin = String(f.get("qualFinancing") ?? "");
  const fv = fin in FINANCING ? fin : blank;
  if (fv !== undefined) out.qualFinancing = fv;
  return out;
}

/** "0–3 months · $25,000 · Both decision makers · Turf, Pavers · Homeowner · Financing" */
export function qualifyingLine(o: QualRead) {
  return [
    o.qualTimeline ? TIMELINES[o.qualTimeline as Timeline] ?? o.qualTimeline : null,
    o.qualBudget != null && Number(o.qualBudget) > 0 ? `$${Number(o.qualBudget).toLocaleString("en-US", { maximumFractionDigits: 0 })} budget` : null,
    o.qualDecisionMakers == null ? null : o.qualDecisionMakers ? "Both decision makers" : "Not both decision makers",
    o.qualProjects?.length ? o.qualProjects.join(", ") : null,
    o.qualHomeowner == null ? null : o.qualHomeowner ? "Homeowner" : "Not the homeowner",
    o.qualFinancing ? FINANCING[o.qualFinancing as Financing] ?? o.qualFinancing : null,
  ].filter(Boolean).join(" · ");
}

/** Budget ranges for the report. */
export const BUDGET_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: "Under $10k", min: 0.01, max: 10_000 },
  { label: "$10k–$25k", min: 10_000, max: 25_000 },
  { label: "$25k–$50k", min: 25_000, max: 50_000 },
  { label: "$50k+", min: 50_000, max: Infinity },
];
export function budgetBucket(v: unknown) {
  const n = v == null ? 0 : Number(v);
  if (!(n > 0)) return "No budget given";
  return BUDGET_BUCKETS.find((b) => n >= b.min && n < b.max)?.label ?? "$50k+";
}

/**
 * Qualifying in the appointment notes (Ron + David, 2026-12-09): what the setter asked while booking goes into the sales
 * appointment's notes so the rep sees it on the appointment, the calendar and their phone alert. It's one line that starts
 * with "Qualifying:" at the top of the notes, rewritten whenever the answers change; anything else in the notes is left alone.
 */
export const QUAL_NOTE_PREFIX = "Qualifying: ";

/** The notes with the "Qualifying:" line taken out (what the edit box shows, since that line looks after itself). */
export function withoutQualifyingNote(notes: string | null | undefined) {
  const rest = (notes ?? "").split("\n").filter((l) => !l.startsWith(QUAL_NOTE_PREFIX)).join("\n").trim();
  return rest || null;
}

/** The notes with the current "Qualifying:" line on top (or none, when nothing has been asked). */
export function withQualifyingNote(notes: string | null | undefined, q: QualRead) {
  const rest = withoutQualifyingNote(notes);
  const line = qualifyingLine(q);
  if (!line) return rest;
  const star = isQualified(q) ? "⭐ Qualified · " : "";
  return [`${QUAL_NOTE_PREFIX}${star}${line}`, rest].filter(Boolean).join("\n");
}

/** Splits appointment notes into the "Qualifying:" answers and the rest, for showing them apart. */
export function splitQualifyingNote(notes: string | null | undefined) {
  const line = (notes ?? "").split("\n").find((l) => l.startsWith(QUAL_NOTE_PREFIX));
  return { qualifying: line ? line.slice(QUAL_NOTE_PREFIX.length).trim() : null, rest: withoutQualifyingNote(notes) };
}
