import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { usd } from "@/lib/format";

export default async function Dashboard() {
  await requireAccess("dashboard");
  const real: Prisma.OpportunityWhereInput = { customer: { isTest: false } };
  const [won, lost, open, ar, backlog] = await Promise.all([
    db.opportunity.aggregate({ where: { ...real, stage: { isWon: true } }, _sum: { value: true }, _count: true }),
    db.opportunity.count({ where: { ...real, stage: { isLost: true } } }),
    db.opportunity.aggregate({ where: { ...real, stage: { isWon: false, isLost: false } }, _sum: { value: true }, _count: true }),
    db.invoice.aggregate({ where: { status: { notIn: ["void", "draft"] }, customer: { isTest: false } }, _sum: { balance: true, paid: true } }),
    db.job.aggregate({ where: { customer: { isTest: false }, stage: { isWon: false, isLost: false, key: { notIn: ["payment_pending", "on_hold"] } } }, _sum: { contractValue: true }, _count: true }),
  ]);
  const closeRate = won._count + lost ? (won._count / (won._count + lost)) * 100 : 0;
  const tiles = [
    { label: "Sold revenue", value: usd(won._sum.value), href: "/pipeline" },
    { label: "Close rate", value: `${closeRate.toFixed(0)}%`, sub: `${won._count} won of ${won._count + lost} decided` },
    { label: "Average ticket", value: usd(Number(won._sum.value ?? 0) / Math.max(won._count, 1)) },
    { label: "Open pipeline", value: usd(open._sum.value), sub: `${open._count} opportunities`, href: "/pipeline" },
    { label: "Collected", value: usd(ar._sum.paid) },
    { label: "Outstanding balances", value: usd(ar._sum.balance) },
    { label: "Production backlog", value: usd(backlog._sum.contractValue), sub: `${backlog._count} jobs` },
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => {
          const body = (
            <div className="bg-white rounded-xl border border-slate-200 p-5 h-full">
              <p className="text-sm text-slate-500">{t.label}</p>
              <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{t.value}</p>
              {t.sub && <p className="text-xs text-slate-500 mt-1">{t.sub}</p>}
            </div>
          );
          return t.href ? <Link key={t.label} href={t.href}>{body}</Link> : <div key={t.label}>{body}</div>;
        })}
      </div>
      <p className="text-xs text-slate-500">Figures exclude test records. Imported from Jobber; full history arrives with the complete client export.</p>
    </div>
  );
}
