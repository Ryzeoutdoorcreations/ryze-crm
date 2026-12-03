/**
 * "Sold with" automations (David 2026-12-01): when a sold project includes certain products (BBQ islands / outdoor
 * kitchens and pergolas to start), it lands in a production stage of its own ("To Order") instead of Scheduled By Rep,
 * because those items have to be ordered well ahead of the install.
 *
 *  - Products are found from the approved quote's lines with the same words as the Gallery styles (Settings > Gallery),
 *    so "Outdoor Kitchens" and "Pergolas" mean the same thing everywhere. Removal / demo lines don't count.
 *  - Rules live in the setting `automations.soldWith` and are edited on Settings > Automations.
 *  - While a job is in To Order, ticking checklist steps doesn't pull it out. The PM taps "Items ordered" on the job page
 *    and it goes back into the normal flow. The install day starting still moves it to In Progress.
 */
import "server-only";
import { db } from "@/lib/db";
import { galleryStyles, stylesIn, type GalleryStyle } from "@/lib/gallery";

export const TO_ORDER = "to_order";
export type SoldWithRule = { id: string; active: boolean; styles: string[]; stageKey: string };

const KEY = "automations.soldWith";
// Pergolas left this rule on 2026-12-02: they have their own pipeline now (src/lib/pergola.ts), with the PO drafted at signing.
export const DEFAULT_SOLD_WITH: SoldWithRule[] = [{ id: "long-lead", active: true, styles: ["kitchens"], stageKey: TO_ORDER }];

export async function soldWithRules(): Promise<SoldWithRule[]> {
  const v = (await db.setting.findUnique({ where: { key: KEY } }))?.value as SoldWithRule[] | undefined;
  return Array.isArray(v) ? v : DEFAULT_SOLD_WITH;
}
export async function saveSoldWithRules(rules: SoldWithRule[], userId: string) {
  await db.setting.upsert({ where: { key: KEY }, update: { value: rules, updatedById: userId }, create: { key: KEY, value: rules, updatedById: userId } });
}

/** Lines that take something out rather than put something in ("Remove existing pergola") never count. */
const NOT_NEW = /\b(remov\w*|demo\w*|haul\w*|tear[- ]?out|repair\w*|relocat\w*)\b/i;

type Line = { name: string; section: string | null };
/** The quote lines that match each style, e.g. { pergolas: ["Alumawood pergola 12x16"] }. */
export function linesByStyle(lines: Line[], styles: GalleryStyle[]) {
  const out = new Map<string, string[]>();
  for (const l of lines) {
    const text = [l.section, l.name].filter(Boolean).join(" ");
    if (NOT_NEW.test(text)) continue;
    for (const key of stylesIn(text, styles)) out.set(key, [...(out.get(key) ?? []), l.name]);
  }
  return out;
}

/** The approved option's lines (falls back to the selected / first option, like the Gallery). */
export async function quoteLines(quoteId: string | null | undefined): Promise<Line[]> {
  if (!quoteId) return [];
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { approvedOptionId: true,
    options: { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, select: { name: true, section: true } } } } } });
  const opt = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
  return opt?.lineItems ?? [];
}

/** Which stage a newly sold project should start in, and why. Null = the usual first stage. */
export async function startStageFor(quoteId: string | null | undefined) {
  const rules = (await soldWithRules()).filter((r) => r.active && r.styles.length);
  if (!rules.length || !quoteId) return null;
  const [styles, lines] = await Promise.all([galleryStyles(), quoteLines(quoteId)]);
  const found = linesByStyle(lines, styles);
  for (const r of rules) {
    const hits = r.styles.filter((k) => found.has(k));
    if (!hits.length) continue;
    const stage = await db.pipelineStage.findFirst({ where: { pipeline: "PRODUCTION", key: r.stageKey } });
    if (!stage) continue;
    const labels = hits.map((k) => styles.find((s) => s.key === k)?.label ?? k);
    return { stage, why: `has ${labels.join(" and ")}` };
  }
  return null;
}

/** For the job page card: the items to order ahead on this job, by style. */
export async function orderAheadFor(quoteId: string | null | undefined) {
  const [styles, lines, rules] = await Promise.all([galleryStyles(), quoteLines(quoteId), soldWithRules()]);
  const wanted = new Set(rules.filter((r) => r.active && r.stageKey === TO_ORDER).flatMap((r) => r.styles));
  const found = linesByStyle(lines, styles);
  return styles.filter((s) => wanted.has(s.key) && found.has(s.key)).map((s) => ({ label: s.label, items: [...new Set(found.get(s.key))] }));
}

/**
 * The PM tapped "Items ordered": the job goes back into the normal flow, to Intro call made if the welcome call is
 * already ticked, otherwise to Scheduled By Rep. Returns the stage name.
 */
export async function finishOrdering(jobId: string, userId: string, note: string) {
  const { moveProject } = await import("@/lib/sales-flow");
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { stage: { select: { key: true } } } });
  if (job.stage?.key !== TO_ORDER) throw new Error("This job isn't in To Order any more.");
  const called = await db.jobChecklistItem.count({ where: { jobId, step: { movesToStageKey: "intro_call" } } });
  const next = await db.pipelineStage.findFirstOrThrow({ where: { pipeline: "PRODUCTION", key: called ? "intro_call" : "newly_sold" } });
  await moveProject(jobId, next.id, { userId, reason: `Items ordered${note ? `: ${note}` : ""}` });
  return next.name;
}
