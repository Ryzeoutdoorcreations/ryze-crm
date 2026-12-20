import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy } from "@/lib/academy-server";
import { REQ_LABELS, asGuide, asReqs, asSim, optionalCourseKeys, programSims, type Requirements } from "@/lib/academy-program";
import { deleteReferenceAction, saveProgramAction, saveReferenceAction } from "../../../program-actions";

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-slate-900";

/** Owner/Admin: certification requirements, comprehensive final assessment and Quick Reference for a program. */
export default async function ProgramManagePage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const program = await db.academyProgram.findUnique({ where: { key } });
  if (!program) notFound();
  const [cat, refs, courses] = await Promise.all([
    db.academyCategory.findUnique({ where: { id: program.categoryId }, select: { slug: true } }),
    db.academyReference.findMany({ where: { programId: program.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    db.academyCourse.findMany({ where: { categoryId: program.categoryId, status: "published" }, orderBy: { order: "asc" }, select: { id: true, key: true, title: true, examDraw: true, passScore: true, guide: true } }),
  ]);
  const reqs = asReqs(program.requirements);
  const sim = asSim(program.requirements);
  const sims = await programSims(program.categoryId);
  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6">
      <Link href={`/academy/c/${cat?.slug ?? ""}`} className="text-sm text-violet-700">‹ {program.title}</Link>
      <h1 className="text-2xl font-bold text-slate-900">⚙️ Program settings</h1>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}

      <form action={saveProgramAction} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <input type="hidden" name="id" value={program.id} />
        <h2 className="font-semibold text-slate-900">Certification requirements</h2>
        <p className="text-sm text-slate-500">The certificate is issued automatically when every checked requirement is met, never before.</p>
        {(Object.keys(REQ_LABELS) as (keyof Requirements)[]).filter((k) => k !== "simulations" || sims.length).map((k) => (
          <label key={k} className="flex items-center gap-3 text-[15px] text-slate-800"><input type="checkbox" name={`req_${k}`} defaultChecked={reqs[k]} className="h-5 w-5" />{REQ_LABELS[k]}</label>
        ))}
        {sims.length > 0 && (
          <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-3 text-sm">
            <input type="hidden" name="simForm" value="1" />
            <h3 className="font-semibold text-slate-900">Onyx AI simulations</h3>
            <div className="grid grid-cols-2 gap-3">
              <label>Pass mark (score)<input name="simPass" type="number" min={1} max={100} defaultValue={sim.simPass} className={input} /></label>
              <label>Different simulations to pass<input name="simMin" type="number" min={0} max={sims.length} defaultValue={sim.simMin} className={input} /></label>
            </div>
            <p className="text-slate-600">Required simulations (must be among the passes):</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {sims.map((x) => <label key={x.id} className="flex items-center gap-2"><input type="checkbox" name="simRequired" value={x.key ?? ""} defaultChecked={sim.simRequired.includes(x.key ?? "")} className="h-4 w-4" />{x.key} {x.title}</label>)}
            </div>
          </div>
        )}
        {courses.some((c) => !asGuide(c.guide).simulator && c.key) && (
          <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
            <input type="hidden" name="courseForm" value="1" />
            <h3 className="font-semibold text-slate-900">Courses that count toward the certificate</h3>
            <p className="text-slate-600">Unchecked courses are optional: people can still take them, but the program certificate doesn&apos;t wait for them. Certificates already issued are never taken back.</p>
            {courses.filter((c) => !asGuide(c.guide).simulator && c.key).map((c) => (
              <label key={c.id} className="flex items-center gap-2"><input type="hidden" name="courseKey" value={c.key!} />
                <input type="checkbox" name="courseRequired" value={c.key!} defaultChecked={!optionalCourseKeys(program.requirements).includes(c.key!)} className="h-4 w-4" />{c.title}</label>
            ))}
          </div>
        )}
        {courses.filter((c) => asGuide(c.guide).practical?.sims.length).map((c) => { const pr = asGuide(c.guide).practical!; return (
          <div key={c.id} className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/50 p-3 text-sm">
            <input type="hidden" name="practicalCourse" value={c.id} />
            <h3 className="font-semibold text-slate-900">{c.title}: course certificate practical requirement</h3>
            <label className="block">Simulations to complete (scored){" "}<input name={`practicalComplete_${c.id}`} type="number" min={0} max={pr.sims.length} defaultValue={pr.complete} className={input} /></label>
            <p className="text-slate-600">Simulations that must be passed:</p>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-5">{pr.sims.map((k) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" name={`practicalPass_${c.id}`} value={k} defaultChecked={pr.pass.includes(k)} className="h-4 w-4" />{k.replace("ASM-", "")}</label>)}</div>
          </div>
        ); })}
        <h2 className="pt-2 font-semibold text-slate-900">Comprehensive final assessment</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label>Questions (drawn from every lesson check)<input name="finalDraw" type="number" min={5} max={200} defaultValue={program.finalDraw} className={input} /></label>
          <label>Pass mark %<input name="finalPass" type="number" min={1} max={100} defaultValue={program.finalPass} className={input} /></label>
        </div>
        <button className="w-full rounded-xl bg-slate-900 py-2.5 font-semibold text-white">Save settings</button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900">Step assessments</h2>
        <p className="text-sm text-slate-500">Each step&apos;s final assessment is drawn from its own lesson checks. Change the question count or pass mark on the course&apos;s edit page.</p>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {courses.map((c) => <li key={c.id}><Link href={`/academy/manage/course/${c.id}`} className="flex justify-between gap-2 py-2"><span className="text-slate-900">{c.title}</span><span className="shrink-0 text-slate-500">{c.examDraw} questions · {c.passScore}% ›</span></Link></li>)}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Quick Reference</h2>
        {refs.map((r) => (
          <details key={r.id} id={`r-${r.id}`} className="rounded-2xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer font-semibold text-slate-900">{r.emoji} {r.title}</summary>
            <form action={saveReferenceAction} className="mt-3 space-y-2 text-sm">
              <input type="hidden" name="id" value={r.id} /><input type="hidden" name="programId" value={program.id} />
              <div className="grid grid-cols-[4rem_1fr] gap-2"><input name="emoji" defaultValue={r.emoji} className={input} aria-label="Emoji" /><input name="title" defaultValue={r.title} className={input} aria-label="Title" /></div>
              <textarea name="body" defaultValue={r.body} rows={r.kind === "text" ? 14 : 3} className={`${input} font-mono text-[13px]`} aria-label="Text" />
              {r.kind !== "text" && <p className="text-xs text-slate-500">The calculator itself follows the discount policy (rep up to 10%, MOD above 10% through 15%, above 15% David or a Super Admin). Only this note is editable.</p>}
              <button className="w-full rounded-xl bg-slate-900 py-2 font-semibold text-white">Save</button>
            </form>
            {r.kind === "text" && <form action={deleteReferenceAction} className="mt-2"><input type="hidden" name="id" value={r.id} /><button className="text-sm text-rose-700">Remove from Quick Reference</button></form>}
          </details>
        ))}
        <details className="rounded-2xl border border-dashed border-slate-300 bg-white p-4">
          <summary className="cursor-pointer font-semibold text-violet-700">+ Add a resource</summary>
          <form action={saveReferenceAction} className="mt-3 space-y-2 text-sm">
            <input type="hidden" name="programId" value={program.id} />
            <div className="grid grid-cols-[4rem_1fr] gap-2"><input name="emoji" defaultValue="📄" className={input} aria-label="Emoji" /><input name="title" required placeholder="Title" className={input} /></div>
            <textarea name="body" rows={8} placeholder={"Text. Blank line = new paragraph, \"- \" bullets, **bold**, \"### \" headings, \"| a | b |\" tables, \"RYZE STANDARD:\" box."} className={input} />
            <button className="w-full rounded-xl bg-slate-900 py-2 font-semibold text-white">Add</button>
          </form>
        </details>
      </section>
    </div>
  );
}
