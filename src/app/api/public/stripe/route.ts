/** Stripe webhook: POST /api/public/stripe (Stripe dashboard → Developers → Webhooks). Signed with STRIPE_WEBHOOK_SECRET. */
import { NextResponse } from "next/server";
import { handleStripeEvent, stripeSignatureOk } from "@/lib/stripe";

export const maxDuration = 26;

export async function POST(req: Request) {
  const raw = await req.text();
  if (!stripeSignatureOk(req.headers.get("stripe-signature"), raw)) return NextResponse.json({ error: "Bad or missing Stripe signature" }, { status: 401 });
  let ev: Parameters<typeof handleStripeEvent>[0];
  try { ev = JSON.parse(raw); } catch { return NextResponse.json({ error: "Not JSON" }, { status: 400 }); }
  try {
    return NextResponse.json({ ok: true, result: await handleStripeEvent(ev) });
  } catch (e) {
    console.error("Stripe webhook failed", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
