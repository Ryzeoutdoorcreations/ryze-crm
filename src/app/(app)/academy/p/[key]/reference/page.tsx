import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { programFor, refSlug } from "@/lib/academy-program";

/** A program's Quick Reference: word tracks, procedures, policies, cheat sheets and the discount calculator. */
export default async function ReferenceListPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ q?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const q = (sp.q ?? "").trim().slice(0, 80);
  const program = await programFor(s, key);
  if (!program) notFound();
  const [all, cat] = await Promise.all([
    db.academyReference.findMany({ where: { programId: program.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    db.academyCategory.findUnique({ where: { id: program.categoryId }, select: { slug: true } }),
  ]);
  // Search: every word must appear in the title or text; show the matching lines.
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const refs = words.length ? all.filter((r) => words.every((w) => `${r.title} ${r.body}`.toLowerCase().includes(w))) : all;
  const hits = (body: string) => body.split("\n").map((l) => l.replace(/\*\*/g, "").replace(/^[-#|\s]+/, "").trim()).filter((l) => l && words.some((w) => l.toLowerCase().includes(w))).slice(0, 3);
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={`/academy/c/${cat?.slug ?? ""}`} className="text-sm text-violet-700">‹ {program.title}</Link>
      <header className="rounded-3xl bg-gradient-to-br from-emerald-700 to-slate-900 p-5 text-white sm:p-7">
        <span className="text-4xl" aria-hidden>📚</span>
        <h1 className="mt-1 text-2xl font-bold">Quick Reference</h1>
        <p className="mt-1 text-white/80">The official word tracks, procedures and policies, ready to pull up before or after an appointment.</p>
      </header>
      <form className="flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Search word tracks and policies (e.g. think about it, MOD, 7%)" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-[15px]" aria-label="Search the Quick Reference" />
        <button className="rounded-xl bg-slate-900 px-4 font-semibold text-white">Search</button>
      </form>
      {words.length > 0 && <p className="text-sm text-slate-500">{refs.length} result{refs.length === 1 ? "" : "s"} for &ldquo;{q}&rdquo; · <Link href={`/academy/p/${program.key}/reference`} className="font-semibold text-violet-700">Clear</Link></p>}
      <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {refs.map((r, i) => (
          <li key={r.id} className={i ? "border-t border-slate-100" : ""}>
            <Link href={`/academy/p/${program.key}/reference/${refSlug(program, r)}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-xl" aria-hidden>{r.emoji}</span>
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{r.title}{r.kind !== "text" && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">Interactive</span>}</span>
                {words.length > 0 && hits(r.body).map((h, i) => <span key={i} className="mt-0.5 block truncate text-xs text-slate-500">{h}</span>)}</span>
              <span className="text-slate-400">›</span>
            </Link>
          </li>
        ))}
        {!refs.length && <li className="px-4 py-3 text-sm text-slate-500">{words.length ? "No matches." : "Nothing here yet."}</li>}
      </ul>
    </div>
  );
}
