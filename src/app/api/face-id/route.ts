import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createFaceIdKey, removeFaceIdKey } from "@/lib/face-id";
import { audit } from "@/lib/audit";

/** Turn on Face ID sign-in for this phone: gives the app a new sign-in key to keep behind Face ID (src/lib/face-id.ts). */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { device?: string };
  const { key, id } = await createFaceIdKey(session.user.id, typeof body.device === "string" ? body.device : null);
  await audit(session.user.id, "user", session.user.id, "face_id_on");
  return NextResponse.json({ key, id, email: session.user.email });
}

/** Turn it off for this phone. */
export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { key?: unknown; id?: unknown };
  await removeFaceIdKey(session.user.id, { key: typeof body.key === "string" ? body.key : undefined, id: typeof body.id === "string" ? body.id : undefined });
  await audit(session.user.id, "user", session.user.id, "face_id_off");
  return NextResponse.json({ ok: true });
}
