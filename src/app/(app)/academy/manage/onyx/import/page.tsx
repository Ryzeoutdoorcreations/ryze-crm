import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canManageAcademy } from "@/lib/academy-server";
import { ImportForm } from "@/components/onyx/import-form";

/** Owner/Admin: give Onyx a spec sheet, supplier guide, install manual or notes; it pulls out facts to review. */
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-6">
      <Link href="/academy/manage/onyx" className="text-sm text-violet-700">‹ Teach Onyx</Link>
      <header>
        <h1 className="text-xl font-bold text-slate-900">Teach Onyx from a document</h1>
        <p className="text-slate-600">Upload a spec sheet, supplier guide, install manual or a photo of one, or paste text. Onyx pulls out the facts as drafts. Nothing is used until you check and keep them.</p>
      </header>
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      <section className="rounded-2xl border border-slate-200 bg-white p-4"><ImportForm /></section>
    </div>
  );
}
