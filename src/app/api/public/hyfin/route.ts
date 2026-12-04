/**
 * Hyfin invoice webhook: POST /api/public/hyfin?key=… (the address RyzeOS gives Hyfin on each invoice it makes).
 * The body isn't trusted (Hyfin doesn't document signing): any call just makes RyzeOS ask Hyfin what was paid or refunded.
 */
import { NextResponse } from "next/server";
import { hyfinHookKeyOk, syncHyfin } from "@/lib/hyfin";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!hyfinHookKeyOk(new URL(req.url).searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await syncHyfin()) }); }
  catch (e) {
    console.error("Hyfin webhook check failed", e);
    // Still 200: Hyfin shouldn't stop calling us; the 5-minute check catches up.
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}
