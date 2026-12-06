import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { toConfirm } from "@/lib/academy";
import { asSteps, canManageAcademy } from "@/lib/academy-server";
import { approveLessonAction } from "../../actions";

/** Owner/Admin: every lesson pending administrative approval, by course. */
export default async function Approvals() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const rows = await db.academyLesson.findMany({ where: { approval: "pending" }, orderBy: [{ module: { course: { category: { order: "asc" } } } }, { module: { course: { order: "asc" } } }, { module: { order: "asc" } }, { order: "asc" }],
    select: { id: true, title: true, emoji: true, steps: true, module: { select: { course: { select: { id: true, title: true, status: true, category: { select: { name: true } } } } } } } });
  const groups = new Map<string, { title: string; cat: string; status: string; lessons: typeof rows }>();
  for (const r of rows) {
    const c = r.module.course;
    if (!groups.has(c.id)) groups.set(c.id, { title: c.title, cat: c.category.name, status: c.status, lessons: [] });
    groups.get(c.id)!.lessons.push(r);
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy/manage" className="text-sm text-violet-700">‹ Manage courses</Link>
      <h1 className="text-2xl font-bold text-slate-900">Pending approval</h1>
      <p className="text-slate-600">These lessons were drafted from what RyzeOS already knows. Amber notes mark Ryze-specific details (install methods, policies, scripts) that only you can fill in. Open a lesson, fill in the notes, and approve it. Onyx only treats approved lessons as company policy.</p>
      {[...groups.entries()].map(([id, g]) => (
        <section key={id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <Link href={`/academy/manage/course/${id}`} className="block border-b border-slate-100 bg-slate-50 px-4 py-2.5">
            <span className="font-semibold text-slate-900">{g.title}</span> <span className="text-xs text-slate-500">{g.cat}{g.status !== "published" ? ` · ${g.status}` : ""}</span>
          </Link>
          <ul className="divide-y divide-slate-100">
            {g.lessons.map((l) => {
              const n = toConfirm(asSteps(l.steps));
              return (
                <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
                  <Link href={`/academy/manage/lesson/${l.id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{l.emoji} {l.title}</span>
                    <span className="text-xs text-amber-800">{n ? `${n} note${n === 1 ? "" : "s"} to fill in` : "Ready to review"}</span>
                  </Link>
                  <form action={approveLessonAction}>
                    <input type="hidden" name="id" value={l.id} /><input type="hidden" name="approve" value="1" /><input type="hidden" name="ret" value="/academy/manage/approvals" />
                    <button className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">Approve</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!rows.length && <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900">Everything is approved. 🎉</p>}
    </div>
  );
}
