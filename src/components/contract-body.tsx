import type { Scope } from "@/lib/contracts";
import { usd } from "@/lib/format";

const UNIT: Record<string, string> = { EACH: "", SQFT: " sq ft", LINFT: " lin ft", HOUR: " hr" };

/** The contract as the customer reads and signs it; shared by the office view and the signing page. */
export function ContractBody({ c, choices }: { c: { number: number; title: string; scope: unknown; terms: string; total: unknown; depositAmount: unknown; paymentMethod: string; paymentChosenAt?: Date | null; financingLender?: string | null };
  choices?: { cashPct: number; finPct: number } }) {
  const undecided = !!choices && !c.paymentChosenAt;
  const scope = c.scope as Scope;
  const total = Number(c.total), deposit = Number(c.depositAmount);
  return (
    <div className="space-y-5">
      <section>
        <h2 className="font-semibold text-slate-900">Scope of work: {scope.option}</h2>
        {scope.notes && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700" data-testid="work-description">{scope.notes}</p>}
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {scope.items.map((l, i) => (
            <li key={i} className="py-2 flex gap-3">
              <div className="flex-1"><p className="font-medium">{l.name}</p>{l.description && <p className="whitespace-pre-line text-slate-500">{l.description}</p>}
                <p className="text-slate-500">{l.qtyNote ?? <>{l.quantity}{UNIT[l.unit] ?? ""} × {usd(l.unitPrice, 2)}</>}</p></div>
              <span className="tabular-nums">{usd(l.total, 2)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 text-sm space-y-1 border-t border-slate-200 pt-2">
          {scope.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="tabular-nums">−{usd(scope.discount, 2)}</dd></div>}
          <div className="flex justify-between font-semibold text-base"><dt>Contract price</dt><dd className="tabular-nums">{usd(total, 2)}</dd></div>
          {undecided ? <>
            <div className="flex justify-between gap-3"><dt>Deposit if paying by card or check</dt><dd className="tabular-nums">{choices!.cashPct}% ({usd(Math.round(total * choices!.cashPct) / 100, 2)})</dd></div>
            <div className="flex justify-between gap-3"><dt>Deposit if financing with GoodLeap</dt><dd className="tabular-nums">{choices!.finPct}% ({usd(Math.round(total * choices!.finPct) / 100, 2)})</dd></div>
            <p className="text-slate-600">The customer chooses how to pay right after signing. The deposit is due then, and the balance as set out in the terms.</p>
          </> : <>
            <div className="flex justify-between"><dt>Deposit due at signing</dt><dd className="tabular-nums">{usd(deposit, 2)}</dd></div>
            <div className="flex justify-between"><dt>Balance</dt><dd className="tabular-nums">{usd(total - deposit, 2)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>Payment</dt><dd>{c.paymentMethod === "financing" ? `Financing through ${c.financingLender || "GoodLeap"}` : "Card, check or bank transfer"}</dd></div>
          </>}
        </dl>
      </section>
      <section>
        <h2 className="font-semibold text-slate-900">Terms</h2>
        <div className="mt-2 whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">{c.terms}</div>
      </section>
    </div>
  );
}
