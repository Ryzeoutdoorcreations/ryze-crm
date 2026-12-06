/** An Academy photo, video or download (?thumb=1 for the small copy), for anyone signed in. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { MEDIA_SELECT, serveMedia } from "@/lib/academy-media";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const m = await db.academyMedia.findUnique({ where: { id }, select: MEDIA_SELECT });
  if (!m) return new Response("Not found", { status: 404 });
  return serveMedia(req, m);
}
