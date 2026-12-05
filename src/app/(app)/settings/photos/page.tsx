import { getSetting } from "@/lib/settings";
import { activeRequirements, PHOTO_TAGS } from "@/lib/photos";
import { requireChecklistAdmin } from "../checklist/actions";
import { addRequirementAction, moveRequirementAction, removeRequirementAction, saveInstallMinimumAction, saveRequirementAction } from "./actions";

const input = "rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm bg-white";
const WHEN: Record<string, string> = { site_survey: "Site survey (sales rep, at the appointment)", before: "Before (crew, before demo)", during: "During (crew, while working)", after: "After (crew leader, when finished)" };

/** Settings > Required photos: the photo checklist on every customer and job, and how many photos it takes to book an install. */
export default async function PhotoSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireChecklistAdmin();
  const sp = await searchParams;
  const [reqs, min] = await Promise.all([activeRequirements(), getSetting("photos.minBeforeInstall")]);
  const Fields = ({ r }: { r?: (typeof reqs)[number] }) => (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs text-slate-600">Photo<input name="name" defaultValue={r?.name} required placeholder="e.g. Pool equipment" className={`${input} mt-1 block w-full font-medium`} /></label>
      <label className="text-xs text-slate-600">When<select name="phase" defaultValue={r?.phase ?? "site_survey"} className={`${input} mt-1 block w-full`}>
        {Object.entries(WHEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-xs text-slate-600 sm:col-span-2">Tip shown in the camera (optional)<input name="help" defaultValue={r?.help ?? ""} className={`${input} mt-1 block w-full`} /></label>
      <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2"><input type="checkbox" name="requiredToBook" defaultChecked={r?.requiredToBook} className="h-5 w-5" />
        Needed before the install can be booked (site survey photos only)</label>
    </div>
  );
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Required photos</h1>
        <p className="text-sm text-slate-600">These show as a checklist on every customer&apos;s Photos tab and on each job. In the camera, the team taps which photo they&apos;re taking. The &ldquo;Completed photos&rdquo; checklist step waits until every After photo is in.</p>
      </div>
      {sp.ok && <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <form action={saveInstallMinimumAction} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-sm font-medium text-slate-800">Photos needed before a rep can book the install
          <input name="min" type="number" min={0} max={50} defaultValue={Number(min)} className={`${input} mt-1 block w-24`} /></label>
        <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
        <p className="w-full text-xs text-slate-500">Counted from the customer&apos;s Photos tab (and any yard photos on their quotes). 0 turns this off. Photos marked &ldquo;Needed to book install&rdquo; below are needed too. The design screenshot is skipped when the signed quote already has a design from the drawing tool or 3D builders.</p>
      </form>

      {Object.keys(WHEN).map((phase) => {
        const list = reqs.filter((r) => r.phase === phase);
        return (
          <section key={phase}>
            <h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">{PHOTO_TAGS[phase as keyof typeof PHOTO_TAGS]} <span className="font-normal text-slate-400">{list.length}</span></h2>
            {list.length ? <ul className="space-y-2">{list.map((r) => {
              const i = reqs.indexOf(r);
              return (
                <li key={r.id} className="rounded-xl border border-slate-200 bg-white">
                  <details>
                    <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
                      <span aria-hidden>📷</span>
                      <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{r.name}</span>
                        {r.requiredToBook && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Needed to book install</span>}{r.help && <span className="block text-xs text-slate-500">{r.help}</span>}</span>
                      <span className="text-sm text-violet-700">Edit</span>
                    </summary>
                    <div className="space-y-3 border-t border-slate-100 px-4 py-3">
                      <form action={saveRequirementAction} className="space-y-3"><input type="hidden" name="id" value={r.id} /><Fields r={r} />
                        <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button></form>
                      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        {i > 0 && <form action={moveRequirementAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="up" /><button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">↑ Move up</button></form>}
                        {i < reqs.length - 1 && <form action={moveRequirementAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="dir" value="down" /><button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">↓ Move down</button></form>}
                        <form action={removeRequirementAction} className="ml-auto"><input type="hidden" name="id" value={r.id} /><button className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700">Remove</button></form>
                      </div>
                    </div>
                  </details>
                </li>);
            })}</ul> : <p className="px-1 text-sm text-slate-500">None.</p>}
          </section>);
      })}

      <details className="rounded-xl border border-violet-200 bg-white px-4 py-3">
        <summary className="cursor-pointer font-medium text-violet-800">+ Add a required photo</summary>
        <form action={addRequirementAction} className="mt-3 space-y-3"><Fields /><button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add</button></form>
      </details>
    </div>
  );
}
