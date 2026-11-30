/** The RyzeOS iPhone/iPad app saves (POST) or forgets (DELETE) its Apple notification token for whoever is signed in. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
const TOKEN = /^[0-9a-f]{32,200}$/i;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { token?: string } | null;
  const token = b?.token?.trim() ?? "";
  if (!TOKEN.test(token)) return Response.json({ error: "That device didn't give a notification token." }, { status: 400 });
  // One phone, one person: signing in as someone else on the same iPad moves its notifications to them.
  await db.deviceToken.upsert({ where: { token }, update: { userId: s.user.id, lastUsedAt: new Date() }, create: { token, userId: s.user.id } });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ ok: true });
  const b = (await req.json().catch(() => null)) as { token?: string } | null;
  if (b?.token) await db.deviceToken.deleteMany({ where: { token: b.token, userId: s.user.id } });
  return Response.json({ ok: true });
}
