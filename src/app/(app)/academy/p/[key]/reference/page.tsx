import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { programFor, refSlug } from "@/lib/academy-program";

/** A program's Quick Reference: word tracks, procedures, policies, cheat sheets and the discount calculator. */
export default async function ReferenceListPage({ params }: { params: Promise<{ key: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const { key } = await params;
  const program = await programFor(s, key);
  if (!program) notFound();
  const [refs, cat] = await Promise.all([
    db.academyReference.findMany({ where: { programId: program.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    db.academyCategory.findUnique({ where: { id: program.categoryId }, select: { slug: true } }),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={`/academy/c/${cat?.slug ?? ""}`} className="text-sm text-violet-700">‹ {program.title}</Link>
      <header className="rounded-3xl bg-gradient-to-br from-emerald-700 to-slate-900 p-5 text-white sm:p-7">
        <span className="text-4xl" aria-hidden>📚</span>
        <h1 className="mt-1 text-2xl font-bold">Quick Reference</h1>
        <p className="mt-1 text-white/80">The official word tracks, procedures and policies, ready to pull up before or after an appointment.</p>
      </header>
      <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {refs.map((r, i) => (
          <li key={r.id} className={i ? "border-t border-slate-100" : ""}>
            <Link href={`/academy/p/${program.key}/reference/${refSlug(program, r)}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-xl" aria-hidden>{r.emoji}</span>
              <span className="min-w-0 flex-1 font-medium text-slate-900">{r.title}{r.kind === "discount_calculator" && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Interactive</span>}</span>
              <span className="text-slate-400">›</span>
            </Link>
          </li>
        ))}
        {!refs.length && <li className="px-4 py-3 text-sm text-slate-500">Nothing here yet.</li>}
      </ul>
    </div>
  );
}
