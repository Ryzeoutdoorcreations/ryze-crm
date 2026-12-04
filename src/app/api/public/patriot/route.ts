/**
 * Patriot gateway webhook: POST /api/public/patriot?key=… (add it in the gateway's Webhooks settings, events
 * transaction.*). The body isn't trusted: any call just makes RyzeOS ask the gateway what was paid, voided or refunded.
 */
import { NextResponse } from "next/server";
import { patriotHookKeyOk, syncPatriot } from "@/lib/patriot";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!patriotHookKeyOk(new URL(req.url).searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await syncPatriot()) }); }
  catch (e) {
    console.error("Patriot webhook check failed", e);
    return NextResponse.json({ ok: false, error: (e as Error).message }); // still 200: the 5-minute check catches up
  }
}

/** Same check from a plain link (e.g. tapping the address on Settings > Integrations after a refund in the gateway). */
export const GET = POST;
