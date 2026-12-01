/**
 * Location pings from the RyzeOS iPhone/iPad app while someone is on the clock at an event, sent by the app's native code
 * even when the phone is locked. Same rules as the in-app ping (lib/events.ts ping): leaving the event's area clocks them out.
 * No login cookie here, so the app sends the pass it got from clockPingPassAction.
 */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ping } from "@/lib/events";
import { readClockPingPass } from "@/lib/clock-pass";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { token?: string; lat?: number; lng?: number; accuracy?: number } | null;
  const pass = b?.token ? await readClockPingPass(b.token) : null;
  if (!pass) return Response.json({ clockedOut: true, why: null, error: "expired" }, { status: 401 });
  const lat = Number(b?.lat), lng = Number(b?.lng), accuracy = Number(b?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return Response.json({ clockedOut: false, why: null }, { status: 400 });
  const user = await db.user.findUnique({ where: { id: pass.userId }, select: { active: true, deletedAt: true } });
  if (!user?.active || user.deletedAt) return Response.json({ clockedOut: true, why: null }, { status: 401 });
  const r = await ping(pass.userId, pass.entryId, { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 100 });
  if (r.clockedOut) { revalidatePath("/events", "layout"); revalidatePath("/"); }
  return Response.json({ clockedOut: r.clockedOut, why: "why" in r ? r.why : null });
}
