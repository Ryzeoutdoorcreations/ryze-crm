import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { canManageAcademy, canSeeTeam, learnerCourseWhere, progressFor } from "@/lib/academy-server";
import { asGuide, programStatus } from "@/lib/academy-program";
import { ProgramPanel } from "@/components/academy/program";
import { CourseCard } from "@/components/academy/ui";
import { LEARN_STATES, learnState } from "@/lib/academy";

/** One Academy category and its published courses. */
export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const { slug } = await params;
  const cat = await db.academyCategory.findUnique({ where: { slug } });
  if (!cat || (cat.archived && !canManageAcademy(s.user.role.key))) notFound();
  const courses = await db.academyCourse.findMany({ where: { categoryId: cat.id, ...learnerCourseWhere(s), category: undefined }, orderBy: [{ order: "asc" }, { title: "asc" }],
    select: { id: true, title: true, emoji: true, summary: true, guide: true, _count: { select: { modules: true } } } });
  const prog = await progressFor(s.user.id, courses.map((c) => c.id));
  const program = await db.academyProgram.findUnique({ where: { categoryId: cat.id } });
  const st = program ? await programStatus(s.user.id, program) : null;
  // Advanced Sales Mastery: recommended (not enforced) prerequisites, David's curriculum 2026-12-06.
  let prereq: { label: string; done: boolean; href: string }[] = [];
  if (program?.key === "asm") {
    const [pkTotal, pkDone, sales] = await Promise.all([
      db.academyCourse.count({ where: { status: "published", category: { slug: "products" } } }),
      db.academyCertificate.count({ where: { userId: s.user.id, course: { status: "published", category: { slug: "products" } } } }),
      db.academyProgram.findUnique({ where: { key: "sales10" } }),
    ]);
    const salesCert = sales ? await db.academyProgramCert.findUnique({ where: { userId_programId: { userId: s.user.id, programId: sales.id } } }) : null;
    prereq = [
      { label: `Product Knowledge & Installation Standards (${pkDone} of ${pkTotal} courses)`, done: pkTotal > 0 && pkDone >= pkTotal, href: "/academy/c/products" },
      ...(sales ? [{ label: "Ryze 10-Step Sales Process Certification", done: !!salesCert, href: "/academy/c/sales" }] : []),
    ];
  }
  const drafts = canManageAcademy(s.user.role.key) ? await db.academyCourse.count({ where: { categoryId: cat.id, status: "draft" } }) : 0;
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <header className="rounded-3xl p-5 text-white sm:p-7" style={{ background: `linear-gradient(135deg, ${cat.color}, #0f172a)` }}>
        <span className="text-4xl" aria-hidden>{cat.emoji}</span>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{cat.name}</h1>
        {cat.description && <p className="mt-1 max-w-2xl text-white/80">{cat.description}</p>}
      </header>
      {prereq.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="font-semibold text-slate-900">Recommended first</p>
          <ul className="mt-1 space-y-1">{prereq.map((x) => <li key={x.label}><Link href={x.href} className={x.done ? "text-emerald-800" : "text-slate-700"}>{x.done ? "✓" : "○"} {x.label} ›</Link></li>)}</ul>
          <p className="mt-1 text-xs text-slate-500">Recommended, not required: you can start Advanced Sales Mastery now.</p>
        </section>
      )}
      {program && st && courses.length > 0 && <ProgramPanel program={program} st={st} manage={canManageAcademy(s.user.role.key)} team={canSeeTeam(s.user.role.key)} />}
      {program && courses.length > 0 && <h2 className="pt-1 text-lg font-semibold text-slate-900">{program.key === "sales10" ? `The ${courses.length} steps` : `${courses.length} courses`}</h2>}
      {courses.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => asGuide(c.guide).simulator && st?.sims && program ? (
            <CourseCard key={c.id} href={`/academy/p/${program.key}/simulator`} emoji={c.emoji} title={c.title} sub={c.summary} color={cat.color}
              pct={Math.min(100, Math.round((st.sims.passed.length / Math.max(1, Math.min(st.sims.settings.simMin, st.sims.total))) * 100))}
              meta={`${st.sims.total} AI scenarios · ${st.sims.passed.length} passed`}
              chip={<span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.sims.ok ? LEARN_STATES.completed.tone : st.sims.passed.length ? LEARN_STATES.in_progress.tone : LEARN_STATES.not_started.tone}`}>{st.sims.ok ? "Completed" : st.sims.passed.length ? "In Progress" : "Not Started"}</span>} />
          ) : <CourseCard key={c.id} href={`/academy/course/${c.id}`} emoji={c.emoji} title={c.title} sub={c.summary} pct={prog.get(c.id)?.pct ?? 0} color={cat.color}
            meta={`${c._count.modules} module${c._count.modules === 1 ? "" : "s"} · ${prog.get(c.id)?.done ?? 0}/${prog.get(c.id)?.lessons ?? 0} lessons`}
            chip={(() => { const st = learnState(prog.get(c.id) ?? { done: 0, lessons: 0, pct: 0, certified: null }); return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEARN_STATES[st].tone}`}>{LEARN_STATES[st].label}</span>; })()} />)}
        </div>
      ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">No published courses here yet.</p>}
      {drafts > 0 && <Link href="/academy/manage" className="block rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{drafts} draft course{drafts === 1 ? "" : "s"} in this category are waiting to be reviewed and published. <b>Manage courses ›</b></Link>}
    </div>
  );
}
