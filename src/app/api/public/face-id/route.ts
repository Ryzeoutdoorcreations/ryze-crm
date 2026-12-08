import { NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { userForFaceIdKey } from "@/lib/face-id";
import { audit } from "@/lib/audit";

/** Sign in with the key the app unlocked with Face ID (ios/App/App/FaceId.swift). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { key?: string };
  const user = typeof body.key === "string" ? await userForFaceIdKey(body.key) : null;
  if (!user) return NextResponse.json({ error: "Face ID sign-in has expired on this phone. Sign in with your password to turn it back on." }, { status: 401 });
  await createSession(user.id);
  await audit(user.id, "user", user.id, "login", { via: "face_id" });
  return NextResponse.json({ ok: true });
}
