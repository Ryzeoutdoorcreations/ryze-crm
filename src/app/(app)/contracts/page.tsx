import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { contractScope } from "@/lib/scope";
import { usd, date } from "@/lib/format";

const STATUS: Record<string, string> = { draft: "Draft", sent: "Sent", viewed: "Opened", signed: "Signed", void: "Voided" };

export default async function ContractsPage() {
  const session = await requireAccess("contracts");
  const contracts = await db.contract.findMany({ where: contractScope(session), orderBy: { createdAt: "desc" }, take: 200, include: { customer: { select: { displayName: true } }, invoices: { select: { paid: true, kind: true, status: true } } } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Contracts</h1>
      <p className="text-sm text-slate-500">A contract is made from an approved quote (open the quote and click Create contract).</p>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500"><tr><th className="p-3">#</th><th className="p-3">Customer</th><th className="p-3">Status</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Deposit</th><th className="p-3">Created</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {contracts.map((c) => {
              const paid = c.invoices.filter((i) => i.status !== "void").reduce((s, i) => s + Number(i.paid), 0);
              return (
                <tr key={c.id}>
                  <td className="p-3"><Link href={`/contracts/${c.id}`} className="text-violet-700 hover:underline">{c.number}</Link></td>
                  <td className="p-3">{c.customer.displayName}</td>
                  <td className="p-3">{STATUS[c.status] ?? c.status}</td>
                  <td className="p-3 text-right tabular-nums">{usd(c.total)}</td>
                  <td className="p-3 text-right tabular-nums">{paid > 0 ? `${usd(paid)} paid` : usd(c.depositAmount)}</td>
                  <td className="p-3">{date(c.createdAt)}</td>
                </tr>
              );
            })}
            {!contracts.length && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No contracts yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
