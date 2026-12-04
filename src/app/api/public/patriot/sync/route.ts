/** Called every 5 minutes by netlify/functions/sync-payments.mts: payments, voids and refunds in the Patriot gateway. */
import { NextResponse } from "next/server";
import { automationKeyOk } from "@/lib/automations";
import { syncPatriot } from "@/lib/patriot";

export const maxDuration = 26;

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await syncPatriot()) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 502 }); }
}
