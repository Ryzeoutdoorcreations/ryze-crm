import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

/** A picture of one page of an onboarding packet (not sensitive: it's the blank paperwork). Any signed-in teammate. */
export async function GET(_req: Request, { params }: { params: Promise<{ packetId: string; page: string }> }) {
  if (!(await getSession())) return new Response("Sign in first", { status: 401 });
  const { packetId, page } = await params;
  const p = await db.onboardingPage.findUnique({ where: { packetId_page: { packetId, page: Number(page) || 0 } }, select: { mime: true, data: true } });
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
