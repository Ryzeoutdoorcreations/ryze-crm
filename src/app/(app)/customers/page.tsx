import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { customerScope } from "@/lib/scope";
import { phone } from "@/lib/format";

const PAGE = 50;

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; dup?: string }> }) {
  const session = await requireAccess("customers");
  const { q = "", page = "1", dup } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const where: Prisma.CustomerWhereInput = {
    isTest: false, mergedIntoId: null, AND: [customerScope(session)],
    ...(dup ? { tags: { has: "possible-duplicate" } } : {}),
    ...(term ? { OR: [
      { displayName: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { phone: { contains: term.replace(/\D/g, "") || term } },
      { properties: { some: { OR: [{ street1: { contains: term, mode: "insensitive" } }, { city: { contains: term, mode: "insensitive" } }] } } },
    ] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.customer.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (p - 1) * PAGE, take: PAGE,
      include: { properties: { take: 1 }, opportunities: { take: 1, orderBy: { updatedAt: "desc" }, include: { stage: true } } } }),
    db.customer.count({ where }),
  ]);
  const qs = (n: number) => `?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(dup ? { dup } : {}), page: String(n) })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Customers <span className="text-slate-400 font-normal text-lg">{total.toLocaleString()}</span></h1>
        <form className="flex gap-2 w-full sm:w-auto">
          <input name="q" defaultValue={term} placeholder="Name, phone, email or address" className="flex-1 sm:w-72 rounded-md border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Search</button>
        </form>
      </div>
      <div className="text-sm"><Link href={dup ? "/customers" : "/customers?dup=1"} className="text-violet-700 hover:underline">{dup ? "Show all customers" : "Show possible duplicates"}</Link></div>
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Phone</th><th className="px-4 py-2 font-medium">Email</th><th className="px-4 py-2 font-medium">City</th><th className="px-4 py-2 font-medium">Stage</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-2"><Link className="font-medium text-slate-900 hover:text-violet-700" href={`/customers/${c.id}`}>{c.displayName}</Link>
                  {c.tags.includes("possible-duplicate") && <span className="ml-2 text-xs rounded bg-amber-100 text-amber-800 px-1.5 py-0.5">possible duplicate</span>}</td>
                <td className="px-4 py-2 whitespace-nowrap">{phone(c.phone)}</td>
                <td className="px-4 py-2">{c.email}</td>
                <td className="px-4 py-2">{c.properties[0]?.city ?? c.billingCity}</td>
                <td className="px-4 py-2">{c.opportunities[0] && <span className="text-xs rounded-full px-2 py-0.5 text-white" style={{ background: c.opportunities[0].stage.color }}>{c.opportunities[0].stage.name}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 text-sm">
        {p > 1 && <Link href={qs(p - 1)} className="text-violet-700">← Previous</Link>}
        {p * PAGE < total && <Link href={qs(p + 1)} className="text-violet-700">Next →</Link>}
      </div>
    </div>
  );
}
