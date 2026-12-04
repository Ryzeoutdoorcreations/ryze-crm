/**
 * "Pay now" on a customer's invoice (/i/<token>) or contract (/c/<token>): a plain form post, so it works on any phone
 * or iPad with no app code. Sends the customer to Stripe's secure checkout, then back to the page they came from.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { startCheckout, stripeSite } from "@/lib/stripe";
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
    return NextResponse.redirect(await startCheckout(invoiceId, back, site), 303);
  } catch (e) {
    console.error("Stripe checkout failed", e);
    const sep = back.includes("?") ? "&" : "?";
    return NextResponse.redirect(`${site}${back}${sep}payerror=${encodeURIComponent((e as Error).message)}`, 303);
  }
}
