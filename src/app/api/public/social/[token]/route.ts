/** Where Instagram downloads a scheduled post's photo or video from. The link is signed and stops working after 6 hours. */
import { db } from "@/lib/db";
import { readSocialToken, serveSocialMedia, SOCIAL_MEDIA_SELECT } from "@/lib/social-media";

async function handle(req: Request, params: Promise<{ token: string }>) {
  const t = readSocialToken((await params).token);
  if (!t) return new Response("Link expired", { status: 404 });
  const m = await db.socialMedia.findUnique({ where: { id: t.id }, select: SOCIAL_MEDIA_SELECT });
  if (!m) return new Response("Not found", { status: 404 });
  return serveSocialMedia(req, m, "public");
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  return handle(req, params);
}

export async function HEAD(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await handle(req, params);
  return new Response(null, { status: r.status, headers: r.headers });
}
