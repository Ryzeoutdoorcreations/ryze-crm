import { db } from "@/lib/db";
import { AUTO_RULES, STEP_KINDS, activeSteps } from "@/lib/projects";
import { addStepAction, moveStepAction, removeStepAction, requireChecklistAdmin, saveStepAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm bg-white";

export default async function ChecklistSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireChecklistAdmin();
  const sp = await searchParams;
  const [steps, stages] = await Promise.all([
    activeSteps(),
    db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" }, select: { key: true, name: true } }),
  ]);

  const Fields = ({ s }: { s?: (typeof steps)[number] }) => (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs text-slate-600 sm:col-span-2">Step<input name="name" defaultValue={s?.name} required placeholder="e.g. HOA approved" className={`${input} block w-full font-medium`} /></label>
      <label className="text-xs text-slate-600">Who does it<select name="who" defaultValue={s?.who ?? "pm"} className={`${input} block w-full`}>
        <option value="pm">PM / office</option><option value="crew">Crew leader (from My jobs)</option></select></label>
      <label className="text-xs text-slate-600">Type<select name="kind" defaultValue={s?.kind ?? "check"} className={`${input} block w-full`}>
        {Object.entries(STEP_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-xs text-slate-600">When ticked, move the job to<select name="movesTo" defaultValue={s?.movesToStageKey ?? ""} className={`${input} block w-full`}>
        <option value="">Don&apos;t move it</option>{stages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}</select></label>
      <label className="text-xs text-slate-600">Ticks itself<select name="auto" defaultValue={s?.auto ?? ""} className={`${input} block w-full`}>
        <option value="">No, someone ticks it</option>{Object.entries(AUTO_RULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-xs text-slate-600 sm:col-span-2">Hint (optional)<input name="help" defaultValue={s?.help ?? ""} className={`${input} block w-full`} /></label>
    </div>
  );

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Project checklist</h1>
        <p className="text-sm text-slate-600">Every job gets these steps, in this order. Ticking a step can move the job to the next production stage on its own (it only ever moves forward). Crew leader steps can be ticked from the crew&apos;s My jobs screen.</p>
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.id} className="bg-white rounded-xl border border-slate-200">
            <details>
              <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-semibold text-violet-800">{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{s.name}</span>
                  <span className="block text-xs text-slate-500">{[s.who === "crew" ? "Crew leader" : "PM", s.kind !== "check" ? STEP_KINDS[s.kind] : null, s.auto ? "Ticks itself" : null,
                    s.movesToStageKey ? `→ ${stages.find((st) => st.key === s.movesToStageKey)?.name ?? s.movesToStageKey}` : null].filter(Boolean).join(" · ")}</span></span>
                <span className="text-sm text-violet-700">Edit</span>
              </summary>
              <div className="border-t border-slate-100 px-4 py-3 space-y-3">
                <form action={saveStepAction} className="space-y-3">
                  <input type="hidden" name="id" value={s.id} />
                  <Fields s={s} />
                  <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
                </form>
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {i > 0 && <form action={moveStepAction}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="up" /><button className="rounded-md border border-slate-300 px-3 py-1 text-sm">↑ Move up</button></form>}
                  {i < steps.length - 1 && <form action={moveStepAction}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="down" /><button className="rounded-md border border-slate-300 px-3 py-1 text-sm">↓ Move down</button></form>}
                  <form action={removeStepAction} className="ml-auto"><input type="hidden" name="id" value={s.id} /><button className="rounded-md border border-red-200 px-3 py-1 text-sm text-red-700">Remove step</button></form>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ol>
      <details className="bg-white rounded-xl border border-violet-200 px-4 py-3">
        <summary className="cursor-pointer font-medium text-violet-800">+ Add a step</summary>
        <form action={addStepAction} className="mt-3 space-y-3"><Fields /><button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Add step</button></form>
      </details>
    </div>
  );
}
