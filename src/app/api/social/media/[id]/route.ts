/** A Social calendar photo or video (?thumb=1 for the small copy), for the team. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canSeeSocial } from "@/lib/social-rules";
import { serveSocialMedia, SOCIAL_MEDIA_SELECT } from "@/lib/social-media";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !canSeeSocial(s.perms)) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const m = await db.socialMedia.findUnique({ where: { id }, select: SOCIAL_MEDIA_SELECT });
  if (!m) return new Response("Not found", { status: 404 });
  return serveSocialMedia(req, m, "private");
}
