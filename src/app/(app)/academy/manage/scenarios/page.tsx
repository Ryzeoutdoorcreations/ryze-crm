import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SKILLS } from "@/lib/academy";
import { canManageAcademy } from "@/lib/academy-server";
import { saveScenarioAction } from "../../actions";

const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm";

/** Owner/Admin: the AI homeowners reps practice with. */
export default async function Scenarios({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const sp = await searchParams;
  const list = await db.academyScenario.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy/manage" className="text-sm text-violet-700">‹ Manage courses</Link>
      <h1 className="text-2xl font-bold text-slate-900">🎭 Sales practice customers</h1>
      <p className="text-slate-600">The AI plays these homeowners. Describe who they are, what they want, and what they&apos;ll push back on. The AI also reads the approved Academy lessons, so it won&apos;t invent Ryze facts.</p>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      {[...list, null].map((x) => (
        <details key={x?.id ?? "new"} className="rounded-2xl border border-slate-200 bg-white p-4" open={!x && !list.length}>
          <summary className="cursor-pointer font-semibold text-slate-900">{x ? `${x.title}${x.active ? "" : " (off)"}` : "+ New customer"}</summary>
          <form action={saveScenarioAction} className="mt-3 space-y-2 text-sm">
            {x && <input type="hidden" name="id" value={x.id} />}
            <input name="title" defaultValue={x?.title} placeholder="Short title, like: Price shopper with 3 quotes" className={field} />
            <textarea name="persona" defaultValue={x?.persona} rows={6} placeholder="Who they are, their yard, what they want, their worries and objections, how they talk" className={field} />
            <div className="grid grid-cols-2 gap-2">
              <label>Skill<select name="focus" defaultValue={x?.focus ?? "full"} className={field}>{Object.entries(SKILLS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Difficulty<select name="difficulty" defaultValue={String(x?.difficulty ?? 2)} className={field}><option value="1">Easy</option><option value="2">Normal</option><option value="3">Tough</option></select></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={x?.active ?? true} className="h-5 w-5" /> Show to reps</label>
            <button className="w-full rounded-xl bg-violet-700 py-2.5 font-semibold text-white">Save</button>
          </form>
        </details>
      ))}
    </div>
  );
}
