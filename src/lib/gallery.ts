/**
 * Gallery (David 2026-12-01): every job we've finished, with its photos, sorted by product style (Turf, Pavers, Pergolas,
 * Outdoor Kitchens, Fire Pits). Reps show it to homeowners on the iPad, so it never shows names or street addresses,
 * only the city. Team only for now (David picked that 2026-12-01; no public link).
 *
 *  - A job shows once it has After photos (or photos the team starred to share). Managers can hide a job or a single photo.
 *  - Styles are found from the job's quote lines (or its title, for Jobber jobs) by the words in Settings > Gallery.
 *    A job can have several. Managers can pick them by hand on the job's gallery card, which wins over the automatic ones.
 *  - Before photos are the rep's site survey "Area" photos (David 2026-11-30: those ARE the before photos), plus any
 *    photo tagged Before on the job. The design screenshot is never shown.
 */
import "server-only";
import { db } from "@/lib/db";
import { READY } from "@/lib/photos";
import { stylesInText } from "@/lib/gallery-words";
import { jobDetails, type GalleryDetail } from "@/lib/gallery-details";

export type { GalleryDetail };

export type GalleryStyle = { key: string; label: string; keywords: string };

/** David's list (2026-12-01). Managers edit it in Settings > Gallery. */
export const DEFAULT_STYLES: GalleryStyle[] = [
  { key: "turf", label: "Turf", keywords: "turf, artificial grass, synthetic grass, putting green" },
  { key: "pavers", label: "Pavers", keywords: "paver, travertine, flagstone" },
  { key: "pergolas", label: "Pergolas", keywords: "pergola, ramada, patio cover, alumawood, shade structure, gazebo" },
  { key: "kitchens", label: "Outdoor Kitchens", keywords: "kitchen, bbq, grill, island" },
  { key: "fire_pits", label: "Fire Pits", keywords: "fire pit, firepit, fire feature, fire table, fireplace, fire bowl" },
];

const KEY = "gallery.styles";

export async function galleryStyles(): Promise<GalleryStyle[]> {
  const v = (await db.setting.findUnique({ where: { key: KEY } }))?.value as GalleryStyle[] | undefined;
  return Array.isArray(v) && v.length ? v : DEFAULT_STYLES;
}
export async function saveGalleryStyles(styles: GalleryStyle[], userId: string) {
  await db.setting.upsert({ where: { key: KEY }, update: { value: styles, updatedById: userId }, create: { key: KEY, value: styles, updatedById: userId } });
}

/** Every style whose words appear in the text (unlike warranty, a job can be several styles). */
export const stylesIn = (text: string, styles: GalleryStyle[]) => stylesInText(text, styles);

export { canSeeGallery, canManageGallery, canEditGalleryStyles } from "@/lib/gallery-access";

// ───────────── What the gallery shows ─────────────

export type GalleryPhoto = { id: string; video: boolean; caption: string | null; v: number; hidden?: boolean };
export type GalleryJob = {
  id: string; number: number; city: string | null; title: string | null; when: string;
  styles: string[]; autoStyles: string[]; manual: boolean; hidden: boolean; coverId: string | null;
  after: GalleryPhoto[]; before: GalleryPhoto[];
  /** Paver color, turf type, pergola and kitchen colors… found on the signed quote (see gallery-details.ts). */
  details: GalleryDetail[];
};

const AFTER_PHASES = ["after", "during"];
const BEFORE_PHASES = ["before", "site_survey"];
const month = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", year: "numeric" });
const cap = (s: string | null) => (s ? s.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : null);

/** The jobs in the gallery, newest work first. Managers also get hidden jobs and photos (marked hidden). */
export async function galleryJobs(opts: { manage: boolean }): Promise<GalleryJob[]> {
  const styles = await galleryStyles();
  // Jobs with at least one finished photo to show.
  const jobs = await db.job.findMany({
    where: { customer: { isTest: false }, ...(opts.manage ? {} : { galleryHidden: false }),
      photos: { some: { punchItemId: null, ...READY, ...(opts.manage ? {} : { galleryHidden: false }), OR: [{ phase: "after" }, { shared: true, phase: { in: AFTER_PHASES } }] } } },
    select: { id: true, number: true, title: true, customerId: true, quoteId: true, completedAt: true, createdAt: true,
      galleryStyles: true, galleryStylesManual: true, galleryHidden: true, galleryCoverId: true,
      property: { select: { city: true } }, customer: { select: { billingCity: true } },
      quote: { select: { approvedOptionId: true,
        options: { select: { id: true, selected: true, pergolaDesign: true, bbqDesign: true, lineItems: { where: { isOptional: false }, orderBy: { order: "asc" },
          select: { name: true, section: true, designKey: true, selections: { select: { group: { select: { name: true } }, option: { select: { name: true } } } } } } } } } } },
  });
  if (!jobs.length) return [];
  const ids = jobs.map((j) => j.id), customers = [...new Set(jobs.map((j) => j.customerId))];
  const quoteIds = jobs.map((j) => j.quoteId).filter((x): x is string => !!x);
  const [jobPhotos, surveys, drawings] = await Promise.all([
    db.jobPhoto.findMany({ where: { jobId: { in: ids }, punchItemId: null, ...READY, ...(opts.manage ? {} : { galleryHidden: false }),
      OR: [{ phase: "after" }, { phase: "before" }, { phase: "during", shared: true }] },
      orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, jobId: true, phase: true, kind: true, caption: true, markedUp: true, galleryHidden: true, takenAt: true, createdAt: true, requirement: { select: { name: true, order: true } } } }),
    // Site survey photos sit on the customer (there's no job yet when the rep takes them).
    db.jobPhoto.findMany({ where: { customerId: { in: customers }, jobId: null, phase: "site_survey", kind: "photo", punchItemId: null, ...READY,
      ...(opts.manage ? {} : { galleryHidden: false }), NOT: { requirement: { requiredToBook: true } } },
      orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, customerId: true, caption: true, markedUp: true, galleryHidden: true, requirement: { select: { name: true, order: true } } } }),
    // Site drawings that filled in these quotes (their paver colours).
    quoteIds.length ? db.siteDrawing.findMany({ where: { quoteId: { in: quoteIds } }, select: { quoteId: true, data: true } }) : [],
  ]);
  const view = (p: { id: string; kind?: string; caption: string | null; markedUp: boolean; galleryHidden: boolean; requirement: { name: string } | null }): GalleryPhoto =>
    ({ id: p.id, video: p.kind === "video", caption: p.caption ?? null, v: p.markedUp ? 2 : 1, ...(p.galleryHidden ? { hidden: true } : {}) });
  // The same order as the rep took the areas, so Area 1 before lines up with the first after photo.
  const byReq = <T extends { requirement: { order: number } | null }>(a: T, b: T) => (a.requirement?.order ?? 999) - (b.requirement?.order ?? 999);

  const out: (GalleryJob & { sort: number })[] = [];
  for (const j of jobs) {
    const mine = jobPhotos.filter((p) => p.jobId === j.id);
    const after = mine.filter((p) => AFTER_PHASES.includes(p.phase));
    if (!after.some((p) => !p.galleryHidden) && !opts.manage) continue;
    const before = [...mine.filter((p) => BEFORE_PHASES.includes(p.phase)).sort(byReq), ...surveys.filter((s) => s.customerId === j.customerId).sort(byReq)];
    const q = j.quote, opt = q?.options.find((o) => o.id === q.approvedOptionId) ?? q?.options.find((o) => o.selected) ?? q?.options[0];
    const text = [j.title, ...(opt?.lineItems.map((l) => [l.section, l.name].filter(Boolean).join(" ")) ?? [])].filter(Boolean).join(" | ");
    const autoStyles = stylesIn(text, styles);
    const details = jobDetails({
      lines: (opt?.lineItems ?? []).map((l) => ({ name: l.name, section: l.section, designKey: l.designKey,
        picks: l.selections.map((x) => ({ group: x.group.name, option: x.option?.name ?? null })) })),
      drawings: j.quoteId ? drawings.filter((d) => d.quoteId === j.quoteId).map((d) => d.data) : [],
      pergola: opt?.pergolaDesign ?? null, bbq: opt?.bbqDesign ?? null,
    }, styles);
    const known = new Set(styles.map((s) => s.key));
    const last = after.at(-1);
    const done = j.completedAt ?? last?.takenAt ?? last?.createdAt ?? j.createdAt;
    out.push({ id: j.id, number: j.number, city: cap(j.property?.city ?? j.customer.billingCity ?? null), title: j.title, when: month(done),
      styles: j.galleryStylesManual ? j.galleryStyles.filter((k) => known.has(k)) : autoStyles, autoStyles, manual: j.galleryStylesManual,
      hidden: j.galleryHidden, coverId: j.galleryCoverId && after.some((p) => p.id === j.galleryCoverId) ? j.galleryCoverId : null,
      // The finished After photos first (newest last, so the wide finished shot the crew takes last is usually the cover), then shared progress shots.
      after: [...after.filter((p) => p.phase === "after"), ...after.filter((p) => p.phase !== "after")].map((p) => view({ ...p, caption: p.caption ?? (p.requirement?.name && !/every work area/i.test(p.requirement.name) ? p.requirement.name : null) })),
      before: before.map((p) => view({ ...p, caption: p.caption ?? null })), details, sort: done.getTime() });
  }
  return out.sort((a, b) => b.sort - a.sort).map(({ sort, ...j }) => (void sort, j));
}

/** Can this photo be shown in the gallery? (The gallery's own photo address checks this instead of the customer rules.) */
export async function photoInGallery(id: string, manage: boolean) {
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { id: true, customerId: true, jobId: true, phase: true, galleryHidden: true, punchItemId: true,
    mime: true, blob: true, kind: true, chunks: true, sizeBytes: true, markedUp: true, requirement: { select: { requiredToBook: true } }, job: { select: { galleryHidden: true } } } });
  if (!p || p.punchItemId || (p.galleryHidden && !manage)) return null;
  if (p.jobId) return (AFTER_PHASES.includes(p.phase) || p.phase === "before") && (manage || !p.job?.galleryHidden) ? p : null;
  if (p.phase !== "site_survey" || p.requirement?.requiredToBook) return null;
  // A site survey photo shows only as the before of a job that's in the gallery.
  const ok = await db.job.count({ where: { customerId: p.customerId, ...(manage ? {} : { galleryHidden: false }), photos: { some: { phase: "after" } } } });
  return ok ? p : null;
}
