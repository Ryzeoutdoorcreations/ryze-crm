import { db } from "@/lib/db";

/** A team member's profile photo, public so it shows in customer emails, texts and on /meet/<id>. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.userPhoto.findFirst({ where: { userId: id, user: { active: true, deletedAt: null } }, select: { data: true, mime: true } });
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.mime, "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" } });
}
