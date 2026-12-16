import { usd } from "@/lib/format";
import { PayAmountField } from "./pay-amount-field";

/**
 * The customer's "Pay now" button (our card pay page, or Stripe checkout) and what happened when they came back. Server component: a plain
 * form post, big enough to tap on a phone. Pass either the invoice's or the contract's public token.
 */
export function PayOnline({ amount, label, invoice, contract, present, result, provider, cancelled, error, className = "", editMax }: {
  amount: number; label: string; invoice?: string; contract?: string; present?: boolean;
  result?: { paid: boolean; processing: boolean; amount: number } | null; provider?: "patriot" | "stripe" | null; cancelled?: boolean; error?: string; className?: string;
  /** Rep/office only, with the card gateway: lets them change the amount, up to this (the balance left). */
  editMax?: number;
}) {
  return (
    <div className={`space-y-3 ${className}`}>
      {result?.paid && <p className="rounded-xl border border-green-200 bg-green-50 p-4 text-green-900">✓ Thank you! Your payment of {usd(result.amount, 2)} went through. A receipt is on its way to your email.</p>}
      {result && !result.paid && result.processing && <p className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-900">Your bank payment of {usd(result.amount, 2)} is on its way. Bank transfers take a few business days; we&apos;ll mark it paid as soon as it arrives.</p>}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
      {cancelled && <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700">No payment was made. You can try again whenever you&apos;re ready.</p>}
      {amount > 0 && (
        <form action="/api/public/pay" method="post">
          {invoice && <input type="hidden" name="invoice" value={invoice} />}
          {contract && <input type="hidden" name="contract" value={contract} />}
          {present && <input type="hidden" name="present" value="1" />}
          {editMax && provider === "patriot" ? <PayAmountField standard={amount} max={editMax} label={label} deposit={label === "Deposit"} /> : (
          <button className="w-full rounded-xl bg-violet-700 px-6 py-4 text-lg font-semibold text-white shadow-sm active:bg-violet-800">
            Pay {label.toLowerCase()} online: {usd(amount, 2)}
          </button>)}
          <p className="mt-2 text-center text-xs text-slate-500">{provider === "patriot" ? "🔒 Pay by card on our secure page. Your card number goes straight to our card processor." : "🔒 Secure checkout by Stripe. Pay by card, Apple Pay or Google Pay."}</p>
        </form>
      )}
    </div>
  );
}
