/**
 * Our card pay page sends the card box's one-time nonce here (never the card number). We charge what's owed right now on the
 * invoice and record it, then the page goes back to the customer's invoice or contract with a thank-you.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { chargePatriot, PayDeclined, patriotReady, saveCardOffer } from "@/lib/patriot";
import { payableNow } from "@/lib/stripe";

export const maxDuration = 26;

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { invoice?: string; nonce?: string; expiryMonth?: number; expiryYear?: number; name?: string; zip?: string; consent?: string };
  const inv = b.invoice ? await db.invoice.findUnique({ where: { publicToken: String(b.invoice) }, select: { id: true, number: true, customerId: true, jobId: true } }) : null;
  if (!inv || !(await patriotReady())) return NextResponse.json({ error: "Online payment isn't available right now. Please call our office at (480) 431-6497." }, { status: 400 });
  // Cash/card jobs: keeping the card for the final payment is part of paying the deposit online (David 2026-12-04), so the
  // customer must have ticked the exact authorization we show now.
  const offer = saveCardOffer(await payableNow(inv.id));
  if (offer && b.consent !== offer)
    return NextResponse.json({ error: "Please tick the box to authorize the final payment. If you already did, refresh the page: the amount changed." }, { status: 400 });
  const ip = (req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || undefined;
  try {
    const r = await chargePatriot(inv.id, { nonce: String(b.nonce ?? ""), expiryMonth: Number(b.expiryMonth), expiryYear: Number(b.expiryYear),
      name: String(b.name ?? "").trim(), zip: String(b.zip ?? "").trim() || undefined, save: offer ? { consent: offer, ip } : undefined });
    return NextResponse.json({ ok: true, amount: r.amount });
  } catch (e) {
    if (e instanceof PayDeclined) return NextResponse.json({ error: e.message }, { status: 402 });
    console.error("Card charge failed", e);
    const msg = (e as Error).message;
    await db.activity.create({ data: { type: "payment_problem", body: `Online card payment failed on invoice #${inv.number}: ${msg}`, customerId: inv.customerId, jobId: inv.jobId } });
    // The gateway answered with an error: nothing was charged. No answer at all: we can't know, so don't invite a second charge.
    const answered = typeof (e as { status?: unknown }).status === "number";
    return NextResponse.json({ error: answered
      ? "Your card wasn't charged: our card processor couldn't take the payment right now. Please try again in a minute, or call our office at (480) 431-6497."
      : "We couldn't confirm your payment. Please don't pay again yet: call our office at (480) 431-6497 and we'll check it for you." }, { status: 502 });
  }
}
