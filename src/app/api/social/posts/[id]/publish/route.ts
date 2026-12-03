/** "Post now" (or "Try again" on a post that didn't go out): posts it right away instead of waiting for the 5-minute run. */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { canEditSocial } from "@/lib/social-rules";
import { advancePost, igConnection } from "@/lib/instagram";

export const maxDuration = 26;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canEditSocial(s.perms)) return Response.json({ error: "You can't post to Instagram." }, { status: 403 });
  const { id } = await params;
  if (!(await igConnection())) return Response.json({ error: "Connect Instagram first (Social › Connect Instagram)." }, { status: 400 });
  const p = await db.socialPost.findUnique({ where: { id }, select: { status: true } });
  if (!p) return Response.json({ error: "That post was deleted." }, { status: 404 });
  if (p.status === "published") return Response.json({ error: "This post is already on Instagram." }, { status: 400 });
  if (p.status !== "publishing") {
    await db.socialPost.update({ where: { id }, data: { status: "scheduled", scheduledAt: new Date(), attempts: 0, error: null, lockedUntil: null, updatedById: s.user.id } });
  }
  await audit(s.user.id, "social_post", id, "post_now");
  const r = await advancePost(id, 15_000);
  revalidatePath("/social");
  const after = await db.socialPost.findUnique({ where: { id }, select: { status: true, error: true, permalink: true } });
  return Response.json({ ...r, status: after?.status, error: after?.status === "failed" ? after.error : undefined, permalink: after?.permalink });
}
