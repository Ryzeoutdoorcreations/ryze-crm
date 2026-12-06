/** Social calendar (David, 2026-12-02): saving posts and what the screens show. Posting itself is in instagram.ts. */
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { deleteSocialMedia } from "@/lib/social-media";
import { azDate, isPostType, postProblem, type PostType } from "@/lib/social-rules";

export type SavePostInput = { type: string; caption: string; day: string; time: string; draft: boolean; mediaIds: string[] };

/** Creates or changes a post. Posts already on Instagram (or going up right now) can't be changed. */
export async function savePost(userId: string, input: SavePostInput, id?: string) {
  if (!isPostType(input.type)) throw new Error("Pick Post, Reel or Story.");
  const type: PostType = input.type;
  const caption = String(input.caption ?? "").replace(/\r\n/g, "\n");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day) || !/^\d{2}:\d{2}$/.test(input.time)) throw new Error("Pick a day and time.");
  const when = azDate(input.day, input.time);
  if (Number.isNaN(when.getTime())) throw new Error("Pick a day and time.");
  const ids = [...new Set((input.mediaIds ?? []).filter((x) => typeof x === "string"))];
  const media = await db.socialMedia.findMany({ where: { id: { in: ids }, library: false }, select: { id: true, kind: true, chunks: true, durationS: true, sizeBytes: true, postId: true, uploadedById: true } });
  if (media.length !== ids.length || media.some((m) => m.postId && m.postId !== id)) throw new Error("A photo or video is missing. Remove it and add it again.");
  if (media.some((m) => !m.postId && m.uploadedById !== userId)) throw new Error("A photo or video is missing. Remove it and add it again.");
  if (media.some((m) => m.kind === "video" && !m.chunks)) throw new Error("A video hasn't finished uploading.");
  const ordered = ids.map((x) => media.find((m) => m.id === x)!);
  if (!input.draft) {
    const problem = postProblem(type, caption, ordered.map((m) => ({ kind: m.kind as "photo" | "video", durationS: m.durationS, sizeBytes: m.sizeBytes })));
    if (problem) throw new Error(problem);
    // A few minutes of slack: "now" on the form is a minute or two behind by the time Save is tapped.
    if (when.getTime() < Date.now() - 10 * 60_000) throw new Error("That time has already passed. Pick a later time, or tap Post now.");
  }
  const data = { type, caption, scheduledAt: when, status: input.draft ? "draft" : "scheduled", error: null, attempts: 0, updatedById: userId };

  const postId = await db.$transaction(async (tx) => {
    let pid = id;
    if (pid) {
      const cur = await tx.socialPost.findUnique({ where: { id: pid }, select: { status: true } });
      if (!cur) throw new Error("That post was deleted.");
      if (cur.status === "published" || cur.status === "publishing") throw new Error("This post is already going up on Instagram, so it can't be changed here.");
      await tx.socialPost.update({ where: { id: pid }, data });
    } else {
      pid = (await tx.socialPost.create({ data: { ...data, createdById: userId }, select: { id: true } })).id;
    }
    for (const [i, m] of ordered.entries()) await tx.socialMedia.update({ where: { id: m.id }, data: { postId: pid, order: i } });
    return pid;
  });
  // Media taken off the post.
  const removed = await db.socialMedia.findMany({ where: { postId, id: { notIn: ids } }, select: { id: true } });
  await deleteSocialMedia(removed.map((r) => r.id));
  await audit(userId, "social_post", postId, id ? "update" : "create", { type, status: data.status, scheduledAt: when.toISOString(), media: ids.length });
  return postId;
}

export async function deletePost(userId: string, id: string) {
  const p = await db.socialPost.findUnique({ where: { id }, select: { status: true, media: { select: { id: true } } } });
  if (!p) return;
  if (p.status === "publishing") throw new Error("This post is going up on Instagram right now. Try again in a few minutes.");
  await deleteSocialMedia(p.media.map((m) => m.id));
  await db.socialPost.delete({ where: { id } });
  await audit(userId, "social_post", id, "delete", { status: p.status });
}

export type PostCard = { id: string; type: string; status: string; caption: string; at: string; thumbId: string | null; video: boolean; count: number; permalink: string | null; error: string | null };

/** Posts between two moments, for the calendar. */
export async function postsBetween(from: Date, to: Date): Promise<PostCard[]> {
  const rows = await db.socialPost.findMany({ where: { scheduledAt: { gte: from, lt: to } }, orderBy: { scheduledAt: "asc" },
    select: { id: true, type: true, status: true, caption: true, scheduledAt: true, publishedAt: true, permalink: true, error: true,
      media: { orderBy: { order: "asc" }, select: { id: true, kind: true } } } });
  return rows.map((p) => ({ id: p.id, type: p.type, status: p.status, caption: p.caption, at: (p.publishedAt ?? p.scheduledAt).toISOString(),
    thumbId: p.media[0]?.id ?? null, video: p.media[0]?.kind === "video", count: p.media.length, permalink: p.permalink, error: p.error }));
}
