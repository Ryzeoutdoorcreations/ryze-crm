import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy } from "@/lib/academy-server";
import { FactForm, SourceBadge } from "@/components/onyx/fact-form";
import { deleteFactAction } from "../actions";

export default async function EditFactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const fact = await db.onyxFact.findUnique({ where: { id } });
  if (!fact) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-6">
      <Link href="/academy/manage/onyx" className="text-sm text-violet-700">‹ Teach Onyx</Link>
      <header className="space-y-1">
        <h1 className="text-xl font-bold text-slate-900">{fact.status === "draft" ? "Check this fact" : "Edit fact"}</h1>
        <div className="flex flex-wrap gap-1.5">{fact.status === "draft" ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800">Draft from a document</span> : <SourceBadge source={fact.source} reviewed={fact.reviewed} />}</div>
        {fact.source === "general" && !fact.reviewed && <p className="text-sm text-amber-800">Written as general industry knowledge. If Ryze does it differently, change the answer and set it to &quot;A Ryze standard&quot;.</p>}
      </header>
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4"><FactForm fact={fact} /></section>
      <details className="rounded-2xl border border-rose-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-rose-700">Delete this fact</summary>
        <form action={deleteFactAction} className="mt-2"><input type="hidden" name="id" value={fact.id} />
          <button className="w-full rounded-xl bg-rose-600 py-3 font-semibold text-white">Yes, delete it</button></form>
      </details>
    </div>
  );
}
