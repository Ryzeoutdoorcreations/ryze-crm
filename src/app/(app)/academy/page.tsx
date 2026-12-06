import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { assignmentsFor, audiencesForSession, canManageAcademy, canSeeTeam, learnerCourseWhere, progressFor } from "@/lib/academy-server";
import { CourseCard, DueChip, azDate } from "@/components/academy/ui";
import { can } from "@/lib/permissions";
import { tourInfo } from "@/lib/tutorials";
import { startPracticeForm, startTrainingForm } from "../training/actions";

/**
 * Ryze Academy home (David 2026-12-05): your assigned courses, every category, search, sales practice and certificates.
 */
export default async function AcademyHome({ searchParams }: { searchParams: Promise<{ practiced?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const sp = await searchParams;
  const canPractice = can(s.perms, "quotes", "create");
  const lastPractice = canPractice ? await db.tutorialRun.findFirst({ where: { userId: s.user.id, tour: "practice" }, orderBy: { updatedAt: "desc" } }) : null;
  const where = learnerCourseWhere(s);
  const [assigned, categories, certs, scenarios] = await Promise.all([
    assignmentsFor(s.user),
    db.academyCategory.findMany({ where: { archived: false }, orderBy: [{ order: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, emoji: true, color: true, description: true, _count: { select: { courses: { where } } } } }),
    db.academyCertificate.count({ where: { userId: s.user.id } }),
    audiencesForSession(s).includes("team") ? db.academyScenario.count({ where: { active: true } }) : Promise.resolve(0),
  ]);
  const courses = await db.academyCourse.findMany({ where: { id: { in: assigned.map((a) => a.courseId) }, ...where },
    select: { id: true, title: true, emoji: true, summary: true, category: { select: { name: true, color: true } } } });
  const prog = await progressFor(s.user.id, courses.map((c) => c.id));
  const mine = assigned.filter((a) => courses.some((c) => c.id === a.courseId)).map((a) => ({ a, c: courses.find((c) => c.id === a.courseId)!, p: prog.get(a.courseId)! }))
    .sort((x, y) => Number(!!x.p.certified) - Number(!!y.p.certified) || (x.a.dueAt?.getTime() ?? Infinity) - (y.a.dueAt?.getTime() ?? Infinity));
  const open = mine.filter((m) => !m.p.certified);
  const overdue = open.filter((m) => m.a.dueAt && m.a.dueAt < new Date()).length;
  const donePct = mine.length ? Math.round(mine.reduce((n, m) => n + m.p.pct, 0) / mine.length) : 0;
  const manage = canManageAcademy(s.user.role.key);

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-6">
      <header className="relative overflow-hidden rounded-3xl bg-slate-900 px-5 py-6 text-white sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-violet-600/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-cyan-500/30 blur-3xl" />
        <div className="relative">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">Ryze Outdoor Creations</p>
          <h1 className="mt-1 text-3xl font-bold sm:text-4xl">Ryze Academy</h1>
          <p className="mt-1 max-w-xl text-slate-300">Products, installs, sales and RyzeOS: everything you need to do the job the Ryze way.</p>
          <form action="/academy/search" className="mt-4 flex gap-2">
            <input name="q" type="search" placeholder="Search lessons: turf infill, pergola permits, deposits…" className="min-w-0 flex-1 rounded-xl border-0 bg-white/95 px-4 py-3 text-slate-900 placeholder:text-slate-400" />
            <button className="shrink-0 rounded-xl bg-violet-600 px-4 py-3 font-semibold">Search</button>
          </form>
          <div className="mt-5 grid grid-cols-3 gap-2 text-center sm:max-w-md">
            <div className="rounded-xl bg-white/10 px-2 py-2.5"><span className="block text-2xl font-bold">{donePct}%</span><span className="text-xs text-slate-300">assigned done</span></div>
            <div className="rounded-xl bg-white/10 px-2 py-2.5"><span className="block text-2xl font-bold">{certs}</span><span className="text-xs text-slate-300">certificates</span></div>
            <div className={`rounded-xl px-2 py-2.5 ${overdue ? "bg-rose-500/30" : "bg-white/10"}`}><span className="block text-2xl font-bold">{overdue}</span><span className="text-xs text-slate-300">overdue</span></div>
          </div>
        </div>
      </header>

      {sp.practiced && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">🎉 Practice run finished. The practice customer, quote and contract are deleted. Run it again any time.</p>}

      {canPractice && (
        <section data-tour="train-now" className="rounded-2xl bg-gradient-to-br from-violet-700 to-fuchsia-700 p-5 text-white shadow-sm">
          <p className="text-3xl" aria-hidden>🎯</p>
          <h2 className="mt-1 text-xl font-bold">Train now: a whole sale, hands-on</h2>
          <p className="mt-1 text-[15px] text-violet-100">{tourInfo("practice").blurb} RyzeOS makes the practice customer for you and walks you through every screen.</p>
          <p className="mt-2 text-sm text-violet-200">About {tourInfo("practice").minutes} minutes{lastPractice?.status === "done" ? ` · Last finished ${azDate(lastPractice.finishedAt ?? lastPractice.updatedAt)}` : ""} · No card is charged, nobody gets a text or email, and nothing shows in reports or commissions. The practice customer is deleted when you finish.</p>
          <form action={startPracticeForm} className="mt-4">
            <button className="w-full rounded-xl bg-white py-3.5 text-lg font-semibold text-violet-800">{lastPractice?.status === "active" ? "Start over" : "Train now"}</button>
          </form>
        </section>
      )}

      {(manage || canSeeTeam(s.user.role.key)) && (
        <nav className="flex flex-wrap gap-2">
          {canSeeTeam(s.user.role.key) && <Link href="/academy/team" className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800">📊 Team progress</Link>}
          {manage && <Link href="/academy/manage" className="rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white">✏️ Manage courses</Link>}
          {manage && <Link href="/academy/manage/approvals" className="rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">Pending approval</Link>}
        </nav>
      )}

      <section>
        <div className="mb-2 flex items-end justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Assigned to you</h2>
          {open.length > 0 && <span className="text-sm text-slate-500">{open.length} to finish</span>}
        </div>
        {mine.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mine.map(({ a, c, p }) => (
              <CourseCard key={c.id} href={`/academy/course/${c.id}`} emoji={c.emoji} title={c.title} sub={c.category.name} pct={p.pct} color={c.category.color}
                chip={<DueChip dueAt={a.dueAt} done={!!p.certified} />} />
            ))}
          </div>
        ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">Nothing assigned right now. Browse the categories below.</p>}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Browse</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {categories.filter((c) => c._count.courses > 0 || manage).map((c) => (
            <Link key={c.id} href={`/academy/c/${c.slug}`} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm active:scale-[0.99]">
              <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: c.color }} />
              <span className="text-3xl" aria-hidden>{c.emoji}</span>
              <span className="mt-2 block font-semibold leading-snug text-slate-900">{c.name}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{c._count.courses} course{c._count.courses === 1 ? "" : "s"}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {scenarios > 0 && (
          <Link href="/academy/roleplay" className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-violet-700 to-fuchsia-600 p-5 text-white shadow-sm">
            <span className="text-4xl" aria-hidden>🎭</span>
            <span><span className="block text-lg font-semibold">Sales practice</span><span className="text-sm text-violet-100">Run an appointment with an AI homeowner and get coached on it.</span></span>
          </Link>
        )}
        <Link href="/academy/certificates" className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="text-4xl" aria-hidden>🏅</span>
          <span><span className="block text-lg font-semibold text-slate-900">My certificates</span><span className="text-sm text-slate-500">{certs ? `${certs} earned` : "Finish a course to earn one."}</span></span>
        </Link>
        <form action={startTrainingForm} className="sm:col-span-2">
          <button className="flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm">
            <span className="text-4xl" aria-hidden>🎓</span>
            <span><span className="block text-lg font-semibold text-slate-900">Hands-on RyzeOS walkthrough</span><span className="text-sm text-slate-500">A spotlight shows the one button to tap, on a practice customer.</span></span>
          </button>
        </form>
      </section>
    </div>
  );
}
