/**
 * Our card pay page sends the card box's one-time nonce here (never the card number). We charge what's owed right now on the
 * invoice and record it, then the page goes back to the customer's invoice or contract with a thank-you.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { chargePatriot, PayDeclined, patriotReady } from "@/lib/patriot";
import { checkAmount } from "@/lib/pay-amount";

export const maxDuration = 26;

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({})) as { invoice?: string; nonce?: string; expiryMonth?: number; expiryYear?: number; name?: string; zip?: string; amt?: string; exp?: string; sig?: string };
  const inv = b.invoice ? await db.invoice.findUnique({ where: { publicToken: String(b.invoice) }, select: { id: true, number: true, customerId: true, jobId: true } }) : null;
  if (!inv || !(await patriotReady())) return NextResponse.json({ error: "Online payment isn't available right now. Please call our office at (480) 431-6497." }, { status: 400 });
  const ip = (req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || undefined;
  // A different amount the rep/office picked (signed by our server, so the customer can't change it).
  const signed = b.amt ? checkAmount(inv.id, { amt: b.amt, exp: b.exp, sig: b.sig }) : null;
  if (b.amt && signed == null) return NextResponse.json({ error: "This payment page has expired. Please go back and open it again." }, { status: 400 });
  try {
    const r = await chargePatriot(inv.id, { want: signed, nonce: String(b.nonce ?? ""), expiryMonth: Number(b.expiryMonth), expiryYear: Number(b.expiryYear),
      name: String(b.name ?? "").trim(), zip: String(b.zip ?? "").trim() || undefined, ip });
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
