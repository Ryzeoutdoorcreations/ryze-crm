import { FINANCING, PROJECT_TYPES, TIMELINES, type QualRead } from "@/lib/qualify";

/**
 * Lead qualifying questions (David, 2026-12-05) for Book New Lead, Event sign-up and the customer page.
 * Plain inputs with tap-friendly pill buttons, so it's quick to fill on a phone or at an event booth.
 * `big` = Event sign-up (tablet) sizes. `values` pre-fills the customer page edit form.
 */
export function QualifyFields({ big = false, values, className = "", legend = true }: { big?: boolean; values?: QualRead; className?: string; /** off inside the customer page card, which has its own heading */ legend?: boolean }) {
  const field = big ? "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-lg" : "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";
  const label = big ? "block text-sm font-medium text-slate-700" : "block text-xs font-medium text-slate-600";
  const pill = big ? "px-4 py-2.5 text-base" : "px-3 py-1.5 text-sm";
  const yn = (v?: boolean | null) => (v == null ? undefined : v ? "yes" : "no");
  const Pills = ({ name, options, value, multi }: { name: string; options: [string, string][]; value?: string | string[]; multi?: boolean }) => (
    <div className="mt-1 flex flex-wrap gap-2">
      {options.map(([v, text]) => (
        <label key={v} className="cursor-pointer">
          <input type={multi ? "checkbox" : "radio"} name={name} value={v} className="peer sr-only"
            defaultChecked={Array.isArray(value) ? value.includes(v) : value === v} />
          <span className={`${pill} inline-block select-none rounded-full border border-slate-300 bg-white font-normal text-slate-700 transition peer-checked:border-violet-700 peer-checked:bg-violet-700 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400`}>{text}</span>
        </label>
      ))}
    </div>
  );
  return (
    <fieldset data-tour="lead-qualify" className={`min-w-0 space-y-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3 ${className}`}>
      {legend && <legend className={`px-1 font-semibold text-violet-900 ${big ? "text-base" : "text-sm"}`}>Qualifying</legend>}
      <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <label className={label}>Timeline
          <select name="qualTimeline" defaultValue={values?.qualTimeline ?? ""} className={`${field} mt-1`}>
            <option value="">Pick one…</option>
            {Object.entries(TIMELINES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className={label}>Estimated budget
          <span className="relative mt-1 block">
            <span className={`pointer-events-none absolute inset-y-0 left-0 flex items-center text-slate-400 ${big ? "pl-4 text-lg" : "pl-2 text-sm"}`}>$</span>
            <input name="qualBudget" inputMode="numeric" autoComplete="off" placeholder="e.g. 25,000"
              defaultValue={values?.qualBudget != null && Number(values.qualBudget) > 0 ? Number(values.qualBudget).toLocaleString("en-US", { maximumFractionDigits: 0 }) : ""}
              className={`${field} ${big ? "pl-8" : "pl-5"}`} /></span></label>
        <div className={label}>Can both decision makers be there?
          <Pills name="qualDecisionMakers" options={[["yes", "Yes"], ["no", "No"]]} value={yn(values?.qualDecisionMakers)} /></div>
      </div>
      <div className={label}>Project (tap all that apply)
        <Pills name="qualProjects" multi options={PROJECT_TYPES.map((p) => [p, p])} value={values?.qualProjects ?? []} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={label}>Homeowner?
          <Pills name="qualHomeowner" options={[["yes", "Yes"], ["no", "No"]]} value={yn(values?.qualHomeowner)} /></div>
        <div className={label}>Paying with
          <Pills name="qualFinancing" options={Object.entries(FINANCING)} value={values?.qualFinancing ?? undefined} /></div>
      </div>
    </fieldset>
  );
}
