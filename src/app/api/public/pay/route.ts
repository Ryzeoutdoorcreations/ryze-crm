/**
 * "Pay online" on a customer's invoice (/i/<token>) or contract (/c/<token>): a plain form post, so it works on any phone
 * or iPad with no app code. With Ryze's card gateway set up (David 2026-12-04), opens our own pay page (/pay/<invoice token>)
 * with the gateway's secure card box; otherwise Stripe's checkout. Both come back to the page they came from.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payableNow, startCheckout, stripeSite } from "@/lib/stripe";
import { patriotReady } from "@/lib/patriot";
import { ensureContractInvoice } from "@/lib/contracts";

export const maxDuration = 26;

export async function POST(req: Request) {
  const f = await req.formData();
  const site = stripeSite(req.headers);
  const invoiceToken = String(f.get("invoice") ?? "");
  const contractToken = String(f.get("contract") ?? "");
  const inv = invoiceToken ? await db.invoice.findUnique({ where: { publicToken: invoiceToken }, select: { id: true } }) : null;
  const ct = !inv && contractToken ? await db.contract.findUnique({ where: { publicToken: contractToken }, select: { id: true } }) : null;
  const ctInv = ct ? await ensureContractInvoice(ct.id) : null;
  const invoiceId = inv?.id ?? ctInv?.id;
  // Only ever back to one of our own customer pages.
  const back = inv ? `/i/${invoiceToken}` : ct ? `/c/${contractToken}${f.get("present") ? "?present=1" : ""}` : "/";
  if (!invoiceId) return NextResponse.redirect(`${site}${back}`, 303);
  try {
    if ((await patriotReady())) {
      const { amount } = await payableNow(invoiceId);
      const i = await db.invoice.findUnique({ where: { id: invoiceId }, select: { publicToken: true } });
      if (!(amount > 0) || !i?.publicToken) throw new Error("There's nothing to pay online on this invoice right now.");
      return NextResponse.redirect(`${site}/pay/${i.publicToken}?back=${encodeURIComponent(back)}`, 303);
    }
    return NextResponse.redirect(await startCheckout(invoiceId, back, site), 303);
  } catch (e) {
    console.error("Online payment start failed", e);
    const msg = (e as Error).message;
    // Setup problems (keys, permissions) are for the office, not the customer: log them on the customer, show a plain note.
    const setup = /^Patriot|^Stripe|STRIPE_|refused/.test(msg);
    if (setup) {
      const i = await db.invoice.findUnique({ where: { id: invoiceId }, select: { number: true, customerId: true, jobId: true } });
      if (i) await db.activity.create({ data: { type: "payment_problem", body: `Online payment couldn't start on invoice #${i.number}: ${msg}`, customerId: i.customerId, jobId: i.jobId } });
    }
    const show = setup ? `Online payment isn't available right now. Please call our office at (480) 431-6497 to pay by card. (${msg.slice(0, 160)})` : msg;
    const sep = back.includes("?") ? "&" : "?";
    return NextResponse.redirect(`${site}${back}${sep}payerror=${encodeURIComponent(show)}`, 303);
  }
}
