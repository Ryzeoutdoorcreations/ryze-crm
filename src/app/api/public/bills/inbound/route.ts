/**
 * Resend calls this when an email arrives at ryzeos.net (webhook event email.received). Mail to the bills address
 * becomes vendor bills (src/lib/inbound-bills.ts). Answers fast; the reading happens in /api/public/bills/process.
 */
import { NextResponse } from "next/server";
import { kickProcessing, saveReceivedEmail, verifyResendSignature } from "@/lib/inbound-bills";

export const maxDuration = 26;

export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyResendSignature(body, req.headers)) return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  let event: { type?: string; data?: { email_id?: string } };
  try { event = JSON.parse(body); } catch { return NextResponse.json({ error: "Bad JSON" }, { status: 400 }); }
  if (event.type !== "email.received" || !event.data?.email_id) return NextResponse.json({ ok: true, ignored: event.type ?? "unknown" });
  try {
    const r = await saveReceivedEmail(event.data as Parameters<typeof saveReceivedEmail>[0]);
    if (r.added) await kickProcessing();
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    // A 500 makes Resend try again later.
    console.error("bills inbound failed", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
