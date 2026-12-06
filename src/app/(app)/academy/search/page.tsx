import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ensureAcademy } from "@/lib/academy-seed";
import { searchAcademy } from "@/lib/academy-server";
import { PendingBadge } from "@/components/academy/ui";

/** Knowledge base search across every lesson this person can open. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const q = String((await searchParams).q ?? "").slice(0, 120);
  const hits = q ? await searchAcademy(s, q, 30) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <h1 className="text-2xl font-bold text-slate-900">Search the Academy</h1>
      <form className="flex gap-2">
        <input name="q" type="search" defaultValue={q} autoFocus placeholder="turf for dogs, pergola posts, GoodLeap…" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3" />
        <button className="rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white">Search</button>
      </form>
      <p className="text-sm text-slate-500">Tip: you can also ask Onyx, like &quot;what infill is best for dogs?&quot;</p>
      {q && (hits.length ? (
        <ul className="space-y-2">
          {hits.map((h) => (
            <li key={h.id}><Link href={`/academy/lesson/${h.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4">
              <span className="block font-semibold text-slate-900">{h.emoji} {h.title}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">{h.category} · {h.course}{h.approval !== "approved" && <PendingBadge />}</span>
              <span className="mt-1.5 line-clamp-2 block text-sm text-slate-600">{h.snippet}</span>
            </Link></li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">Nothing found for &quot;{q}&quot;. Try fewer or different words.</p>)}
    </div>
  );
}
