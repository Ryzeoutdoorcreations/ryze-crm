import { db } from "@/lib/db";
import { CREW_KINDS } from "@/lib/crews";
import { requireCrewAdmin } from "./access";
import { addCrewAction, updateCrewAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function CrewsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireCrewAdmin();
  const sp = await searchParams;
  const crews = await db.crewMember.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { user: { select: { name: true, email: true } }, _count: { select: { assignments: true } } } });
  const order = (k: string) => (k === "staff" ? 1 : 0);
  crews.sort((a, b) => Number(b.active) - Number(a.active) || order(a.kind) - order(b.kind) || a.name.localeCompare(b.name));
  return (
    <div className="space-y-5 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Crews</h1>
      <p className="text-sm text-slate-600">Only <b>Field crew</b> and <b>Subcontractors</b> show in crew pickers and as columns on the production calendar. Mark office and sales people as <b>Office / sales</b>, and untick <b>Active</b> for anyone who has left. Their past visits keep their name either way.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {crews.map((c) => (
          <form key={c.id} action={updateCrewAction} className={`flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm ${c.active ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={c.id} />
            <input name="name" defaultValue={c.name} className={`${input} w-44 font-medium`} aria-label="Name" />
            <select name="kind" defaultValue={c.kind} className={input} aria-label="Type">
              {Object.entries(CREW_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input name="phone" defaultValue={c.phone ?? ""} placeholder="Phone" className={`${input} w-32`} aria-label="Phone" />
            <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" name="active" value="1" defaultChecked={c.active} className="accent-violet-700" />Active</label>
            <span className="text-xs text-slate-500">{c._count.assignments} visit{c._count.assignments === 1 ? "" : "s"}{c.user ? ` · login: ${c.user.email}` : ""}</span>
            <button className="ml-auto rounded-md border border-slate-300 px-3 py-1 text-slate-700 hover:border-violet-400">Save</button>
          </form>
        ))}
      </div>
      <form action={addCrewAction} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-600">Name<input name="name" required className={`${input} block w-48`} /></label>
        <label className="text-xs text-slate-600">Type<select name="kind" defaultValue="installer" className={`${input} block`}>
          {Object.entries(CREW_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-xs text-slate-600">Phone<input name="phone" className={`${input} block w-36`} /></label>
        <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Add crew member</button>
      </form>
      <p className="text-xs text-slate-500">To let a crew member log in and see their own jobs, create a Field Crew user in Users and link them to their name there.</p>
    </div>
  );
}
