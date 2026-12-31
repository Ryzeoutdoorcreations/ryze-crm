/**
 * Customer photos, CompanyCam style (2026-12-01). One photo system for the whole company:
 * sales site survey photos on the customer (before there is a job), the crew's before / during / after photos on the job,
 * check-in and punch list photos. Every photo has its tag, who took it, when, and where the phone was (GPS).
 *
 * Required photos (Settings > Required photos) show as a checklist on the customer's Photos tab and on the job,
 * and the "Completed photos" checklist step waits for the required After photos.
 *
 * Storage: on Netlify the bytes go to Netlify Blobs (no size limit worth worrying about, and the database stays small);
 * anywhere else (local, or if Blobs ever fails) they stay in the JobPhoto row like before.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { customerScope, ownOnly } from "@/lib/scope";
import { crewOnJob } from "@/lib/projects";
import type { getSession } from "@/lib/auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** The tags a photo can have, in the order they're shown. Punch list photos ("punch") stay on their punch item. */
export const PHOTO_TAGS = { site_survey: "Site survey", before: "Before", during: "During", after: "After", issue: "Issue" } as const;
export type PhotoTag = keyof typeof PHOTO_TAGS;
export const isTag = (t: string): t is PhotoTag => t in PHOTO_TAGS;
/** Tags that belong to a job (the rest belong to the customer). */
export const JOB_TAGS: PhotoTag[] = ["before", "during", "after"];

const OLD_DESIGN_HELP = "Upload a screenshot of the design (ArcSite). Needed before the install can be booked";
const DESIGN_HELP = "This quote has no design from the drawing tool or 3D builders (like an old Jobber job), so upload a picture of it. Needed before the install can be booked";

/** The starting list (2026-12-01). David edits it in Settings > Required photos. */
const DEFAULT_REQUIREMENTS: { name: string; phase: PhotoTag; help?: string; requiredToBook?: boolean }[] = [
  // David (2026-11-30): the install can't be booked without the design screenshot.
  // David (2026-12-05): a design from the drawing tool / 3D builders on the signed quote counts, so this is only asked for without one.
  { name: "Design screenshot", phase: "site_survey", help: DESIGN_HELP, requiredToBook: true },
  // David (2026-11-30): plain numbered areas instead of named spots, and no required Before photos.
  { name: "Area 1", phase: "site_survey" },
  { name: "Area 2", phase: "site_survey" },
  { name: "Area 3", phase: "site_survey" },
  { name: "Area 4", phase: "site_survey" },
  { name: "Area 5", phase: "site_survey" },
  { name: "Every work area", phase: "after", help: "Same angles as the site survey photos" },
  { name: "Wide shot of the finished project", phase: "after" },
];

export async function ensureRequirements() {
  if (await db.setting.findUnique({ where: { key: "photos.requirementsSeeded" } })) return dedupeRequirements();
  // Pages load several things at once; the lock makes sure only one of them adds the defaults.
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('photos.requirementsSeeded'))`;
    if (await tx.setting.findUnique({ where: { key: "photos.requirementsSeeded" } })) return;
    if (!(await tx.photoRequirement.count())) await tx.photoRequirement.createMany({ data: DEFAULT_REQUIREMENTS.map((r, i) => ({ ...r, order: i })) });
    await tx.setting.create({ data: { key: "photos.requirementsSeeded", value: true } });
  });
  await dedupeRequirements();
}

/** Before the lock above, two page loads at once could add the defaults twice. Removes exact copies no photo uses (once). */
let deduped = false;
async function dedupeRequirements() {
  if (deduped) return;
  if (await db.setting.findUnique({ where: { key: "photos.requirementsDeduped" } })) { deduped = true; return; }
  const all = await db.photoRequirement.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { _count: { select: { photos: true } } } });
  const seen = new Set<string>(), drop: string[] = [];
  for (const r of all) {
    const k = [r.name, r.phase, r.help ?? "", r.order, r.active, r.requiredToBook].join("|");
    if (seen.has(k) && r._count.photos === 0) drop.push(r.id); else seen.add(k);
  }
  if (drop.length) await db.photoRequirement.deleteMany({ where: { id: { in: drop } } });
  // Two page loads at once can both get here; the second's create just loses the race.
  await db.setting.upsert({ where: { key: "photos.requirementsDeduped" }, update: {}, create: { key: "photos.requirementsDeduped", value: { removed: drop.length } } }).catch(() => {});
  deduped = true;
}

/** One time (2026-12-05): the old ArcSite wording on the design screenshot, unless someone already changed it. */
let designHelpFixed = false;
async function fixDesignHelp() {
  if (designHelpFixed) return;
  designHelpFixed = true;
  await db.photoRequirement.updateMany({ where: { help: OLD_DESIGN_HELP }, data: { help: DESIGN_HELP } }).catch(() => {});
}

export async function activeRequirements() {
  await ensureRequirements();
  await fixDesignHelp();
  return db.photoRequirement.findMany({ where: { active: true }, orderBy: [{ order: "asc" }] });
}

// ───────────── Storage ─────────────

type Part = "data" | "thumb" | "original";
const key = (id: string, part: Part) => (part === "data" ? `photo/${id}` : `photo/${id}/${part}`);

/** Netlify Blobs store, or null when not running on Netlify. */
async function store() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "photos", consistency: "strong" });
  } catch (e) { console.error("photos: blobs unavailable", e); return null; }
}

const toArrayBuffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/** Saves the parts to Blobs. Returns false (and the caller keeps them in the database) if Blobs isn't there or fails. */
export async function putParts(id: string, parts: Partial<Record<Part, Buffer | null>>): Promise<boolean> {
  const s = await store();
  if (!s) return false;
  try {
    for (const [part, buf] of Object.entries(parts) as [Part, Buffer | null][]) if (buf) await s.set(key(id, part), toArrayBuffer(buf));
    return true;
  } catch (e) { console.error("photos: blob save failed, keeping in database", e); return false; }
}

export async function getPart(p: { id: string; blob: boolean }, part: Part): Promise<Uint8Array | null> {
  if (p.blob) {
    const s = await store();
    const ab = s ? await s.get(key(p.id, part), { type: "arrayBuffer" }).catch(() => null) : null;
    if (ab) return new Uint8Array(ab);
  }
  const row = await db.jobPhoto.findUnique({ where: { id: p.id }, select: { [part]: true } as { data: true } });
  const v = (row as Record<string, Uint8Array | null> | null)?.[part];
  return v ? new Uint8Array(v) : null;
}

export async function deleteParts(id: string, chunks = 0) {
  const s = await store();
  if (s) {
    for (const part of ["data", "thumb", "original"] as Part[]) await s.delete(key(id, part)).catch(() => {});
    for (let i = 0; i < chunks; i++) await s.delete(chunkKey(id, i)).catch(() => {});
  }
  await db.mediaChunk.deleteMany({ where: { photoId: id } });
}

// ───────────── Videos (saved in 4 MB pieces: a request can carry 6 MB at most) ─────────────

export const CHUNK = 4 * 1024 * 1024;
export const MAX_VIDEO = 400 * 1024 * 1024;
const chunkKey = (id: string, i: number) => `photo/${id}/chunk/${i}`;

/** Saves piece i of a video. Pieces go to Blobs when the video's first piece did, otherwise to MediaChunk rows. */
export async function putChunk(p: { id: string; blob: boolean }, i: number, buf: Buffer) {
  if (p.blob) {
    const s = await store();
    if (s) { await s.set(chunkKey(p.id, i), toArrayBuffer(buf)); return; }
  }
  await db.mediaChunk.upsert({ where: { photoId_idx: { photoId: p.id, idx: i } }, update: { data: buf }, create: { photoId: p.id, idx: i, data: buf } });
}

export async function getChunk(p: { id: string; blob: boolean }, i: number): Promise<Uint8Array | null> {
  if (p.blob) {
    const s = await store();
    const ab = s ? await s.get(chunkKey(p.id, i), { type: "arrayBuffer" }).catch(() => null) : null;
    if (ab) return new Uint8Array(ab);
  }
  const r = await db.mediaChunk.findUnique({ where: { photoId_idx: { photoId: p.id, idx: i } }, select: { data: true } });
  return r ? new Uint8Array(r.data) : null;
}

/** True when Blobs is there (a new video's pieces will go there). */
export const blobsReady = async () => !!(await store());

/** Saves a new photo (bytes to Blobs if it can). */
export async function savePhoto(data: Omit<Parameters<typeof db.jobPhoto.create>[0]["data"], "data" | "thumb" | "blob"> & { customerId: string }, bytes: Buffer, thumb: Buffer | null) {
  const p = await db.jobPhoto.create({ data: { ...data, data: null, thumb: null } as Parameters<typeof db.jobPhoto.create>[0]["data"], select: { id: true } });
  const inBlobs = await putParts(p.id, { data: bytes, thumb });
  await db.jobPhoto.update({ where: { id: p.id }, data: inBlobs ? { blob: true } : { data: bytes, thumb } });
  return p.id;
}

// ───────────── Who can do what ─────────────

/** Can this person see the customer's Photos tab (and add photos there)? */
export async function customerPhotoAccess(s: Session, customerId: string): Promise<"manage" | "add" | "view" | null> {
  if (can(s.perms, "production", "edit") || can(s.perms, "customers", "delete")) return "manage";
  if (!can(s.perms, "customers") && !can(s.perms, "production")) {
    // Pergola installers: the photos of clients on their pergola installs, and they can add their own.
    if (await import("@/lib/pergola").then((m) => m.pergolaCustomer(s, customerId))) return can(s.perms, "pergola", "edit") ? "add" : "view";
    return null;
  }
  if (ownOnly(s) && !(await db.customer.count({ where: { id: customerId, ...customerScope(s) } }))) return null;
  return can(s.perms, "customers", "edit") || can(s.perms, "production", "create") ? "add" : "view";
}

/**
 * One photo: "manage" (office: delete, tag, share any photo), "add" (can mark up and delete their own),
 * "view", or null. Field Crew only ever see photos of jobs they're on.
 */
export async function photoAccess(s: Session, p: { customerId: string; jobId: string | null }): Promise<"manage" | "add" | "view" | null> {
  const c = await customerPhotoAccess(s, p.customerId);
  if (c) return c;
  if (p.jobId && can(s.perms, "production")) return "view";
  if (p.jobId && can(s.perms, "projects") && (await crewOnJob(s, p.jobId))) return "add";
  // The customer's own photos (no job) show on their jobs, so production and the job's crew can look at them.
  if (!p.jobId && can(s.perms, "production")) return "view";
  if (!p.jobId && can(s.perms, "projects") && s.user.crewMember
    && (await db.visit.findFirst({ where: { job: { customerId: p.customerId }, assignments: { some: { crewMemberId: s.user.crewMember.id } } }, select: { id: true } }))) return "view";
  return null;
}

// ───────────── What the screens need ─────────────

const TZ = "America/Phoenix";
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });

export type PhotoView = {
  id: string; tag: string; tagLabel: string; requirementId: string | null; area: string | null; caption: string | null;
  when: string; day: string; by: string | null; mine: boolean; jobId: string | null; jobLabel: string | null;
  lat: number | null; lng: number | null; markedUp: boolean; shared: boolean; v: number; video: boolean; duration: number | null;
  /** Sent by the customer with a service request in their portal */
  fromCustomer: boolean;
};
export type RequirementView = { id: string; name: string; phase: string; help: string | null; requiredToBook?: boolean };

/** Finished uploads only (a video still uploading has no pieces yet). */
export const READY = { OR: [{ kind: "photo" }, { chunks: { gt: 0 } }] } satisfies Prisma.JobPhotoWhereInput;

const PHOTO_SELECT = { id: true, phase: true, requirementId: true, caption: true, createdAt: true, takenAt: true, takenById: true, jobId: true,
  lat: true, lng: true, markedUp: true, shared: true, kind: true, durationS: true, requirement: { select: { name: true } }, takenBy: { select: { name: true } },
  job: { select: { number: true, title: true, serviceCall: { select: { number: true } } } } } as const;

type Row = { id: string; phase: string; requirementId: string | null; caption: string | null; createdAt: Date; takenAt: Date | null; takenById: string | null; jobId: string | null;
  lat: number | null; lng: number | null; markedUp: boolean; shared: boolean; kind: string; durationS: number | null; requirement: { name: string } | null; takenBy: { name: string } | null; job: { number: number; title: string | null; serviceCall: { number: number } | null } | null };

export function photoView(p: Row, userId: string): PhotoView {
  const t = p.takenAt ?? p.createdAt;
  // An Issue photo on a service call with nobody on the team as the taker came from the customer portal (src/lib/warranty-photos.ts).
  const sentByCustomer = !p.takenById && p.phase === "issue" && !!p.job?.serviceCall;
  return { id: p.id, tag: p.phase, tagLabel: (PHOTO_TAGS as Record<string, string>)[p.phase] ?? (p.phase === "punch" ? "Punch list" : p.phase),
    requirementId: p.requirementId, area: p.requirement?.name ?? null, caption: p.caption, when: when(t), day: day(t), by: p.takenBy?.name ?? (sentByCustomer ? "Sent by the customer" : null),
    mine: p.takenById === userId, jobId: p.jobId, jobLabel: p.job ? `Job #${p.job.number}` : null, lat: p.lat, lng: p.lng, markedUp: p.markedUp, shared: p.shared,
    // Changes when the photo is marked up, so the browser doesn't show the old cached copy
    v: p.markedUp ? 2 : 1, video: p.kind === "video", duration: p.durationS, fromCustomer: sentByCustomer };
}

/** The customer's Photos tab: every photo (newest first), the required photo list, and their jobs to file photos under. */
export async function customerPhotos(s: Session, customerId: string) {
  const [rows, reqs, jobs, share] = await Promise.all([
    db.jobPhoto.findMany({ where: { customerId, punchItemId: null, ...READY }, orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }], take: 1000, select: PHOTO_SELECT }),
    activeRequirements(),
    db.job.findMany({ where: { customerId }, orderBy: { number: "desc" }, select: { id: true, number: true, title: true, stage: { select: { isWon: true, isLost: true } } } }),
    db.photoShare.findUnique({ where: { customerId } }),
  ]);
  return {
    photos: rows.map((r) => photoView(r, s.user.id)),
    requirements: reqs.map((r) => ({ id: r.id, name: r.name, phase: r.phase, help: r.help, requiredToBook: r.requiredToBook })),
    jobs: jobs.map((j) => ({ id: j.id, label: `Job #${j.number}${j.title ? ` · ${j.title}` : ""}`, open: !!j.stage && !j.stage.isWon && !j.stage.isLost })),
    share: share && !share.revokedAt ? { token: share.token, viewedAt: share.viewedAt ? when(share.viewedAt) : null } : null,
  };
}

/**
 * One job's photos (job page, My jobs, service calls): the job's own photos plus the customer's photos that aren't filed
 * under any job (site survey photos, and photos added on the customer or at "Pick install date" before or after signing).
 * David (2026-12-09): photos added after the quote was signed didn't show on the job, and the job still said photos were missing.
 */
export async function jobPhotos(s: Session, jobId: string) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { customerId: true, quoteId: true } });
  const [rows, reqs, designs] = await Promise.all([
    db.jobPhoto.findMany({ where: { punchItemId: null, ...READY, OR: [{ jobId }, { customerId: job.customerId, jobId: null }] },
      orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }], select: PHOTO_SELECT }),
    activeRequirements(),
    quoteDesigns(job.quoteId),
  ]);
  return {
    photos: rows.map((r) => photoView(r, s.user.id)),
    // Site survey photos count too; a design on the signed quote stands in for the design screenshot (like installPhotoGate).
    requirements: reqs.filter((r) => ([...JOB_TAGS, "site_survey"] as string[]).includes(r.phase) && !(designs.length && r.phase === "site_survey" && isDesignRequirement(r.name)))
      .map((r) => ({ id: r.id, name: r.name, phase: r.phase, help: r.help, requiredToBook: r.requiredToBook })),
  };
}

/** Are the required After photos in? (The "Completed photos" checklist step waits for them.) Returns the missing ones. */
export async function missingAfterPhotos(jobId: string) {
  const reqs = (await activeRequirements()).filter((r) => r.phase === "after");
  const have = await db.jobPhoto.findMany({ where: { jobId, phase: "after" }, select: { requirementId: true } });
  if (!have.length) return reqs.length ? reqs.map((r) => r.name) : ["After photos"];
  const got = new Set(have.map((h) => h.requirementId));
  return reqs.filter((r) => !got.has(r.id)).map((r) => r.name);
}

export const newShareToken = () => randomBytes(18).toString("base64url");

/** Where a new photo goes, and whether this person may add it there. Throws a message they can read. */
export async function uploadTarget(s: Session, p: { customerId?: string | null; jobId?: string | null }) {
  if (p.jobId) {
    const job = await db.job.findUnique({ where: { id: p.jobId }, select: { customerId: true } });
    if (!job) throw new Error("Job not found.");
    const office = can(s.perms, "production", "edit") || (can(s.perms, "projects") && (await crewOnJob(s, p.jobId)));
    const c = office ? "add" : await customerPhotoAccess(s, job.customerId);
    if (c !== "add" && c !== "manage") throw new Error("You can't add photos to this job.");
    return { customerId: job.customerId, jobId: p.jobId };
  }
  if (!p.customerId) throw new Error("Pick a customer.");
  const c = await customerPhotoAccess(s, p.customerId);
  if (c !== "add" && c !== "manage") throw new Error("You can't add photos for this customer.");
  return { customerId: p.customerId, jobId: null };
}

/** Photos the customer has, before an install can be scheduled (customer photos plus yard photos on their quotes). */
export async function installPhotoCount(customerId: string) {
  const [photos, yard] = await Promise.all([
    db.jobPhoto.count({ where: { customerId, punchItemId: null, ...READY } }),
    db.quoteImage.count({ where: { source: "yard", quote: { customerId } } }),
  ]);
  return photos + yard;
}

// ───────────── Designs on the quote ─────────────

/** Quote pictures that are the job's design (not yard photos or line item photos), by where they came from. */
const DESIGN_SOURCES: { match: (s: string) => boolean; label: string }[] = [
  { match: (s) => s.startsWith("sitemap:"), label: "Site drawing" },
  { match: (s) => s === "pergola3d", label: "Pergola 3D design" },
  { match: (s) => s === "bbq3d", label: "Outdoor kitchen 3D design" },
  { match: (s) => s.startsWith("arcsite:"), label: "ArcSite design" },
];

/** What a quote picture is, for its caption ("Site drawing", "Pergola 3D design"), or null when it isn't a design. */
export function designLabel(source: string | null | undefined) {
  return (source && DESIGN_SOURCES.find((d) => d.match(source))?.label) || null;
}

/**
 * The designs on a quote (David, 2026-12-05): site drawings, pergola and outdoor kitchen 3D designs, and old ArcSite
 * drawings, for the option the customer picked. They go with the job automatically (the job keeps the signed quote),
 * so the crew and PM see them on the work order without anyone uploading a screenshot.
 */
export async function quoteDesigns(quoteId: string | null | undefined) {
  if (!quoteId) return [];
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { approvedOptionId: true, options: { select: { id: true, selected: true }, orderBy: { order: "asc" } },
    images: { where: { lineItemId: null, OR: [{ source: { startsWith: "sitemap:" } }, { source: { in: ["pergola3d", "bbq3d"] } }, { source: { startsWith: "arcsite:" } }] },
      select: { id: true, optionId: true, source: true }, orderBy: { createdAt: "asc" } } } });
  if (!q) return [];
  const option = q.approvedOptionId ?? q.options.find((o) => o.selected)?.id ?? q.options[0]?.id ?? null;
  return q.images.filter((i) => !i.optionId || i.optionId === option)
    .map((i) => ({ id: i.id, label: designLabel(i.source) ?? "Design", url: `/quotes/${quoteId}/image/${i.id}` }));
}

/** A "required to book" photo that a design on the quote stands in for (the design screenshot). */
const isDesignRequirement = (name: string) => /design/i.test(name);

/**
 * The install can't be booked until the customer has enough photos, and every photo marked "Required to book the install"
 * (the design screenshot) is in (David, 2026-11-30). A design on the signed quote counts as the design screenshot
 * (David, 2026-12-05), so it's only asked for when there's none (like jobs from Jobber); uploading one stays optional.
 */
export async function installPhotoGate(customerId: string, quoteId?: string | null) {
  const { getSetting } = await import("@/lib/settings");
  const [need, have, reqs, filled, designs] = await Promise.all([
    getSetting("photos.minBeforeInstall").then((n) => Math.max(0, Number(n) || 0)),
    installPhotoCount(customerId),
    activeRequirements(),
    db.jobPhoto.findMany({ where: { customerId, requirementId: { not: null }, ...READY }, select: { requirementId: true }, distinct: ["requirementId"] }),
    quoteDesigns(quoteId),
  ]);
  // Training practice customers: the walkthrough explains the photo rule, but doesn't make them take real photos.
  if ((await db.customer.findUnique({ where: { id: customerId }, select: { isTest: true } }))?.isTest)
    return { need: 0, have, missing: [] as { id: string; name: string; help: string | null }[], designs, ok: true, requirements: [] as { id: string; name: string; phase: string; help: string | null; requiredToBook: boolean }[] };
  const got = new Set(filled.map((f) => f.requirementId));
  const missing = reqs.filter((r) => r.requiredToBook && !got.has(r.id) && !(designs.length && isDesignRequirement(r.name)))
    .map((r) => ({ id: r.id, name: r.name, help: r.help }));
  return { need, have, missing, designs, ok: have >= need && !missing.length,
    requirements: reqs.filter((r) => r.phase === "site_survey").map((r) => ({ id: r.id, name: r.name, phase: r.phase, help: r.help, requiredToBook: r.requiredToBook })) };
}

/** Why the install can't be booked yet, in a sentence (or null). */
export function gateMessage(g: { need: number; have: number; missing: { name: string }[] }) {
  const parts = [...(g.missing.length ? [`add the ${g.missing.map((m) => m.name.toLowerCase()).join(" and ")}`] : []),
    ...(g.have < g.need ? [`take at least ${g.need} job site photos (${g.have} so far)`] : [])];
  return parts.length ? `Before booking the install, ${parts.join(" and ")}.` : null;
}
