import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUSES } from "@/lib/academy";
import { ensureAcademy } from "@/lib/academy-seed";
import { canManageAcademy } from "@/lib/academy-server";
import { Move } from "@/components/academy/move";
import { createCourseAction, saveCategoryAction } from "../actions";

/** Owner/Admin: every category and course, drafts and archived included. */
export default async function ManagePage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  await ensureAcademy();
  const sp = await searchParams;
  const [cats, pending] = await Promise.all([
    db.academyCategory.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], include: { courses: { orderBy: [{ order: "asc" }, { title: "asc" }],
      select: { id: true, title: true, emoji: true, status: true, audience: true, _count: { select: { modules: true, assignments: true, certificates: true } } } } } }),
    db.academyLesson.groupBy({ by: ["moduleId"], where: { approval: "pending", module: { course: { status: { not: "archived" } } } }, _count: true }),
  ]);
  const modCourse = await db.academyModule.findMany({ where: { id: { in: pending.map((p) => p.moduleId) } }, select: { id: true, courseId: true } });
  const pendingBy = new Map<string, number>();
  for (const p of pending) { const c = modCourse.find((m) => m.id === p.moduleId)?.courseId; if (c) pendingBy.set(c, (pendingBy.get(c) ?? 0) + p._count); }
  const totalPending = pending.reduce((n, p) => n + p._count, 0);
  const ret = "/academy/manage";
  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-2xl font-bold text-slate-900">Manage courses</h1><p className="text-slate-600">Create, edit, publish, archive, reorder and assign. Learners only see published courses.</p></div>
      </header>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Link href="/academy/manage/approvals" className="rounded-2xl border border-amber-300 bg-amber-50 p-4"><span className="block text-2xl font-bold text-amber-900">{totalPending}</span><span className="text-sm text-amber-900">lessons pending approval ›</span></Link>
        <Link href="/academy/team" className="rounded-2xl border border-slate-200 bg-white p-4"><span className="block text-2xl" aria-hidden>📊</span><span className="text-sm text-slate-700">Team progress ›</span></Link>
        <Link href="/academy/manage/scenarios" className="rounded-2xl border border-slate-200 bg-white p-4"><span className="block text-2xl" aria-hidden>🎭</span><span className="text-sm text-slate-700">Sales practice customers ›</span></Link>
        <Link href="/academy/manage/onyx" className="rounded-2xl border border-violet-300 bg-violet-50 p-4"><span className="block text-2xl" aria-hidden>🧠</span><span className="text-sm text-violet-900">Teach Onyx ›</span></Link>
      </div>

      {cats.map((c, ci) => (
        <section key={c.id} className={`overflow-hidden rounded-2xl border bg-white ${c.archived ? "border-dashed border-slate-300 opacity-70" : "border-slate-200"}`}>
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3" style={{ borderTop: `4px solid ${c.color}` }}>
            <span className="text-2xl" aria-hidden>{c.emoji}</span>
            <div className="min-w-0 flex-1"><h2 className="font-semibold text-slate-900">{c.name}{c.archived && <span className="ml-2 text-xs font-normal text-slate-500">(archived)</span>}</h2><p className="truncate text-sm text-slate-500">{c.description}</p></div>
            <Move kind="category" id={c.id} ret={ret} first={ci === 0} last={ci === cats.length - 1} />
          </div>
          <ul className="divide-y divide-slate-100">
            {c.courses.map((co, i) => {
              const st = STATUSES.find((x) => x.key === co.status) ?? STATUSES[0];
              return (
                <li key={co.id} className="flex items-center gap-2 px-4 py-2.5">
                  <Link href={`/academy/manage/course/${co.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="text-xl" aria-hidden>{co.emoji}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-900">{co.title}</span>
                      <span className="flex flex-wrap gap-1.5 text-xs">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${st.tone}`}>{st.label}</span>
                        {pendingBy.get(co.id) ? <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{pendingBy.get(co.id)} pending</span> : null}
                        <span className="text-slate-500">{co._count.modules} modules · {co._count.assignments} assignments · {co._count.certificates} certified</span>
                      </span>
                    </span>
                  </Link>
                  <Move kind="course" id={co.id} ret={ret} first={i === 0} last={i === c.courses.length - 1} />
                </li>
              );
            })}
          </ul>
          <div className="space-y-2 border-t border-slate-100 bg-slate-50 p-3">
            <form action={createCourseAction} className="flex gap-2">
              <input type="hidden" name="categoryId" value={c.id} />
              <input name="title" placeholder="New course title" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
              <button className="shrink-0 rounded-xl bg-violet-700 px-3 py-2.5 text-sm font-semibold text-white">+ Course</button>
            </form>
            <details>
              <summary className="cursor-pointer text-sm font-medium text-slate-600">Edit category</summary>
              <CategoryForm c={c} />
            </details>
          </div>
        </section>
      ))}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">+ New category</h2>
        <CategoryForm />
      </section>
    </div>
  );
}

function CategoryForm({ c }: { c?: { id: string; name: string; emoji: string; description: string; color: string; archived: boolean } }) {
  return (
    <form action={saveCategoryAction} className="mt-2 grid grid-cols-[4rem_1fr] gap-2 text-sm">
      {c && <input type="hidden" name="id" value={c.id} />}
      <input name="emoji" defaultValue={c?.emoji ?? "📘"} aria-label="Emoji" className="rounded-xl border border-slate-300 px-2 py-2.5 text-center" />
      <input name="name" defaultValue={c?.name} placeholder="Category name" required className="rounded-xl border border-slate-300 px-3 py-2.5" />
      <textarea name="description" defaultValue={c?.description} placeholder="One line about it" rows={2} className="col-span-2 rounded-xl border border-slate-300 px-3 py-2.5" />
      <label className="col-span-2 flex items-center gap-3">Color <input type="color" name="color" defaultValue={c?.color ?? "#6d28d9"} className="h-9 w-14 rounded" />
        {c && <span className="ml-auto flex items-center gap-2"><input type="checkbox" name="archived" defaultChecked={c.archived} className="h-5 w-5" /> Archived (hidden)</span>}</label>
      <button className="col-span-2 rounded-xl bg-slate-900 py-2.5 font-semibold text-white">Save category</button>
    </form>
  );
}
