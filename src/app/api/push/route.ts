/** Turn phone/computer notifications on (POST) or off (DELETE) for this device. GET = the public key. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { vapidKeys } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSession())) return Response.json({ error: "Please sign in again." }, { status: 401 });
  return Response.json({ key: (await vapidKeys()).publicKey });
}

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (!b?.endpoint?.startsWith("https://") || !b.keys?.p256dh || !b.keys?.auth) return Response.json({ error: "That device didn't give a subscription." }, { status: 400 });
  const data = { userId: s.user.id, p256dh: b.keys.p256dh, auth: b.keys.auth, userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null, lastUsedAt: new Date() };
  await db.pushSubscription.upsert({ where: { endpoint: b.endpoint }, update: data, create: { endpoint: b.endpoint, ...data } });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ ok: true });
  const b = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (b?.endpoint) await db.pushSubscription.deleteMany({ where: { endpoint: b.endpoint, userId: s.user.id } });
  return Response.json({ ok: true });
}
