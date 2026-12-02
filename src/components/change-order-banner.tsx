import Link from "next/link";
import { usd } from "@/lib/format";
import { UNIT } from "@/lib/change-orders";
import { shortDate } from "@/components/simple-list";
import { createChangeOrderAction, setDoneAction } from "@/app/(app)/change-orders/actions";

export type BannerCO = {
  id: string; number: number; title: string; notes: string | null; total?: number | { toString(): string }; approvedAt: Date | null; doneAt: Date | null;
  lines: { id: string; name: string; description: string | null; quantity: unknown; unit: string }[];
};

/** "Change order work done" tick, for the PM on the job page and the crew on My jobs. */
export function ChangeOrderTick({ co, back, canTick }: { co: Pick<BannerCO, "id" | "number" | "doneAt">; back: string; canTick: boolean }) {
  if (!canTick) return <span className={`text-sm ${co.doneAt ? "text-green-700" : "text-slate-500"}`}>{co.doneAt ? `✅ Done ${shortDate(co.doneAt)}` : "⏳ Not done yet"}</span>;
  return (
    <form action={setDoneAction}>
      <input type="hidden" name="id" value={co.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="done" value={co.doneAt ? "0" : "1"} />
      {co.doneAt
        ? <button className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm font-medium text-green-800">✅ Done {shortDate(co.doneAt)} · Undo</button>
        : <button className="w-full rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white active:bg-orange-700 sm:w-auto">✓ Change order #{co.number} work done</button>}
    </form>
  );
}

/**
 * The can't-miss box at the top of a job (and on the crew's My jobs card): every signed change order with what's being
 * added, and a tick for when the work is done. Prices only for people who see money; Field Crew never get them.
 */
export function ChangeOrderBanner({ cos, pending = [], showPrices, canTick, back, newFor }: {
  cos: BannerCO[]; pending?: { id: string; number: number; status: string }[]; showPrices: boolean; canTick: boolean; back: string;
  /** Office: show "+ Change order" for this customer/job. */
  newFor?: { customerId: string; jobId: string } | null;
}) {
  if (!cos.length && !pending.length) {
    return newFor ? (
      <form action={createChangeOrderAction} className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2.5 text-sm">
        <input type="hidden" name="customerId" value={newFor.customerId} /><input type="hidden" name="jobId" value={newFor.jobId} />
        <span className="text-slate-500">Customer adding onto the project?</span>
        <button className="font-medium text-violet-700 hover:underline">＋ Change order</button>
      </form>
    ) : null;
  }
  const open = cos.filter((c) => !c.doneAt).length;
  return (
    <section id="change-orders" className={`scroll-mt-20 space-y-3 rounded-xl border-2 p-4 sm:p-5 ${open ? "border-orange-400 bg-orange-50" : "border-green-200 bg-green-50/60"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className={`text-lg font-bold ${open ? "text-orange-900" : "text-green-900"}`}>📝 {cos.length ? `Change order${cos.length === 1 ? "" : "s"} on this job` : "Change order coming"}</h2>
          {cos.length > 0 && <p className={`text-sm ${open ? "text-orange-800" : "text-green-800"}`}>{open ? `The customer added onto this project. ${open === 1 ? "This is" : `These ${open} are`} not on the original work order. Do ${open === 1 ? "it" : "them"} at the install.` : "All change order work is done."}</p>}
        </div>
        {newFor && (
          <form action={createChangeOrderAction}>
            <input type="hidden" name="customerId" value={newFor.customerId} /><input type="hidden" name="jobId" value={newFor.jobId} />
            <button className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-violet-700">＋ Change order</button>
          </form>
        )}
      </div>
      {cos.map((co) => (
        <div key={co.id} className={`space-y-2 rounded-lg border bg-white p-3 ${co.doneAt ? "border-green-200" : "border-orange-200"}`}>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <p className="font-semibold text-slate-900">{newFor ? <Link href={`/change-orders/${co.id}`} className="hover:underline">Change order #{co.number}</Link> : `Change order #${co.number}`}{co.title && co.title !== "Change order" ? ` · ${co.title}` : ""}</p>
            <span className="text-xs text-slate-500">signed {shortDate(co.approvedAt)}</span>
            {showPrices && co.total !== undefined && <span className="ml-auto text-sm font-semibold tabular-nums text-slate-900">+{usd(co.total, 2)}</span>}
          </div>
          {co.notes && <p className="whitespace-pre-wrap text-sm text-slate-700">{co.notes}</p>}
          <ul className="space-y-1 text-sm">{co.lines.map((l) => (
            <li key={l.id} className="border-t border-slate-100 pt-1">
              <b className="font-semibold">{Number(l.quantity).toLocaleString()} {UNIT[l.unit] ?? l.unit}</b> · {l.name}
              {l.description && <p className="whitespace-pre-wrap text-slate-500">{l.description}</p>}
            </li>))}</ul>
          <ChangeOrderTick co={co} back={back} canTick={canTick} />
        </div>
      ))}
      {pending.map((p) => (
        <p key={p.id} className="text-sm text-slate-600">
          {newFor ? <Link href={`/change-orders/${p.id}`} className="font-medium text-violet-700 hover:underline">Change order #{p.number}</Link> : `Change order #${p.number}`}
          {" "}{p.status === "draft" ? "is a draft (not sent to the customer yet)" : "is waiting for the customer's signature"}. It shows up here for the crew once it&apos;s signed.</p>
      ))}
    </section>
  );
}
