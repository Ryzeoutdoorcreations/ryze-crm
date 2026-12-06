/**
 * Social Library (David, 2026-12-06): a place on the Social page to drop and keep videos and photos, like a Google
 * Drive folder, so they're ready to pick when making a post. Items are SocialMedia rows with library = true and no post.
 * A Library video put on a post isn't copied (the post's row points at it with sourceId); a Library photo is re-made
 * for the post in the browser, like Gallery photos, so it can be cropped for the feed.
 */
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { deleteSocialMedia } from "@/lib/social-media";

export type LibraryItem = { id: string; kind: "photo" | "video"; name: string; folder: string; sizeBytes: number | null; durationS: number | null;
  width: number | null; height: number | null; createdAt: string; ready: boolean; v: number; usedAt: string | null };

export const cleanFolder = (f: unknown) => String(f ?? "").replace(/[\u0000-\u001f/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
export const cleanName = (n: unknown) => String(n ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

export async function libraryItems(): Promise<LibraryItem[]> {
  const rows = await db.socialMedia.findMany({ where: { library: true }, orderBy: { createdAt: "desc" }, take: 2000,
    select: { id: true, kind: true, name: true, folder: true, sizeBytes: true, durationS: true, width: true, height: true, createdAt: true, chunks: true, usedAt: true } });
  return rows.map((r) => ({ id: r.id, kind: r.kind === "video" ? "video" : "photo", name: r.name || (r.kind === "video" ? "Video" : "Photo"), folder: r.folder,
    sizeBytes: r.sizeBytes, durationS: r.durationS, width: r.width, height: r.height, createdAt: r.createdAt.toISOString(),
    ready: r.kind !== "video" || r.chunks > 0, v: r.createdAt.getTime(), usedAt: r.usedAt?.toISOString() ?? null }));
}

export async function libraryFolders(): Promise<string[]> {
  const rows = await db.socialMedia.groupBy({ by: ["folder"], where: { library: true, folder: { not: "" } } });
  return rows.map((r) => r.folder).sort((a, b) => a.localeCompare(b));
}

export async function updateLibraryItem(userId: string, id: string, input: { name?: unknown; folder?: unknown; used?: unknown }) {
  const m = await db.socialMedia.findFirst({ where: { id, library: true }, select: { id: true } });
  if (!m) throw new Error("That file was deleted.");
  const data: { name?: string; folder?: string; usedAt?: Date | null } = {};
  if (typeof input.used === "boolean") data.usedAt = input.used ? new Date() : null;
  if (input.name !== undefined) { const n = cleanName(input.name); if (!n) throw new Error("Give it a name."); data.name = n; }
  if (input.folder !== undefined) data.folder = cleanFolder(input.folder);
  await db.socialMedia.update({ where: { id }, data });
  await audit(userId, "social_library", id, "update", data);
}

/** Deletes Library files. A video on a post that hasn't gone out yet stays until that post is done or changed. */
export async function deleteLibraryItems(userId: string, ids: string[]) {
  const items = await db.socialMedia.findMany({ where: { id: { in: ids }, library: true }, select: { id: true, name: true } });
  const inUse = await db.socialMedia.findMany({ where: { sourceId: { in: items.map((i) => i.id) }, post: { status: { notIn: ["published", "failed"] } } }, select: { sourceId: true } });
  const busy = new Set(inUse.map((u) => u.sourceId));
  const ok = items.filter((i) => !busy.has(i.id));
  // Posts already published or failed that used one: they keep the record, but the bytes go.
  if (ok.length) await db.socialMedia.updateMany({ where: { sourceId: { in: ok.map((i) => i.id) } }, data: { chunks: 0 } });
  await deleteSocialMedia(ok.map((i) => i.id));
  if (ok.length) await audit(userId, "social_library", ok[0].id, "delete", { count: ok.length });
  return { deleted: ok.length, kept: items.filter((i) => busy.has(i.id)).map((i) => i.name ?? "Video") };
}

/** A Library video onto a post: a new row pointing at the Library item's bytes. */
export async function libraryVideoForPost(userId: string, id: string) {
  const m = await db.socialMedia.findFirst({ where: { id, library: true, kind: "video" } });
  if (!m || !m.chunks) throw new Error("That video isn't in the Library (or hasn't finished uploading).");
  const r = await db.socialMedia.create({ data: { kind: "video", mime: m.mime, sizeBytes: m.sizeBytes, chunks: m.chunks, blob: m.blob, durationS: m.durationS,
    width: m.width, height: m.height, sourceId: m.id, libraryRefId: m.id, uploadedById: userId }, select: { id: true } });
  return { id: r.id, durationS: m.durationS, sizeBytes: m.sizeBytes };
}

/** A post went out on Instagram: its Library files move to Used (David 2026-12-06), so they aren't posted twice by accident. */
export async function markLibraryUsed(postId: string) {
  const rows = await db.socialMedia.findMany({ where: { postId, libraryRefId: { not: null } }, select: { libraryRefId: true } });
  const ids = rows.map((r) => r.libraryRefId!).filter(Boolean);
  if (ids.length) await db.socialMedia.updateMany({ where: { id: { in: ids }, library: true, usedAt: null }, data: { usedAt: new Date() } });
}
