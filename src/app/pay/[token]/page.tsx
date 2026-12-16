import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { loadInvoice } from "@/lib/invoice-view";
import { payableChosen, payableNow } from "@/lib/stripe";
import { checkAmount } from "@/lib/pay-amount";
import { patriotPublicKey, patriotReady, patriotScript } from "@/lib/patriot";
import { usd } from "@/lib/format";
import { CardPayForm } from "@/components/card-pay-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pay Ryze Outdoor Creations", robots: { index: false, follow: false } };

/** Only ever back to one of our own customer pages. */
const safeBack = (b: string | undefined, token: string) => (b && /^\/(i|c)\/[A-Za-z0-9_-]+(\?present=1)?$/.test(b) ? b : `/i/${token}`);

/**
 * Our own card pay page (David 2026-12-04: the gateway's hosted pages cost $5 a link). The card box is the gateway's
 * Hosted Tokenization, so the card number goes from the customer's browser straight to the gateway. The amount is what's
 * owed right now, worked out on our server.
 */
export default async function PayPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ back?: string; amt?: string; exp?: string; sig?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const back = safeBack(sp.back, token);
  const inv = await loadInvoice({ publicToken: token });
  if (!inv || inv.status === "draft") notFound();
  // An amount the rep/office picked (signed by our server; see lib/pay-amount). Expired or changed: back to the standard amount.
  const signed = sp.amt ? checkAmount(inv.id, sp) : null;
  const ready = await patriotReady();
  const owed = !ready ? null : signed != null ? await payableChosen(inv.id, signed).catch(() => null) ?? await payableNow(inv.id) : await payableNow(inv.id);
  const chosen = signed != null && owed?.amount === signed ? { amt: sp.amt!, exp: sp.exp!, sig: sp.sig! } : null;
  const { amount, label } = owed ?? { amount: 0, label: "" };
  return (
    <main className="min-h-screen bg-[#ecebe7] px-4 py-6">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center gap-3">
          <Image src="/ryze-logo.png" alt="" width={44} height={44} className="rounded-lg" />
          <div>
            <p className="font-semibold text-slate-900">Ryze Outdoor Creations</p>
            <p className="text-sm text-slate-500">Invoice #{inv.number}{inv.subject ? ` · ${inv.subject}` : ""}</p>
          </div>
        </div>
        {amount > 0 ? (
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{label} due now</p>
            <p className="text-3xl font-bold tabular-nums text-slate-900">{usd(amount, 2)}</p>
            <CardPayForm token={token} back={back} amount={amount} chosen={chosen} name={inv.customer.displayName ?? ""} publicKey={patriotPublicKey()} script={patriotScript()} />
          </div>
        ) : (
          <div className="rounded-2xl bg-white p-5 text-slate-700 shadow-sm">
            <p>There&apos;s nothing to pay online on this invoice right now.</p>
            <a href={back} className="mt-3 inline-block font-semibold text-violet-700">← Back</a>
          </div>
        )}
        <p className="text-center text-xs text-slate-500">Questions? Call us at (480) 431-6497.</p>
      </div>
    </main>
  );
}
