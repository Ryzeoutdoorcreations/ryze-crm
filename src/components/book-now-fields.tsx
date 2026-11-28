/**
 * Optional "book it now" fields inside a lead form. Leaving the time empty saves the lead without an appointment.
 * Field names start with appt so they don't mix with the lead's own fields.
 */
export function BookNowFields({ reps, large = false, open = false }: { reps: { id: string; name: string }[]; large?: boolean; open?: boolean }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const field = large ? "w-full rounded-lg border border-slate-300 px-4 py-3 text-lg" : "rounded-md border border-slate-300 px-2 py-1.5 text-sm block";
  const label = large ? "block text-sm font-medium text-slate-700" : "text-xs text-slate-600";
  return (
    <details open={open} className={`rounded-lg border border-teal-200 bg-teal-50/50 ${large ? "p-4" : "p-3"} sm:col-span-3`}>
      <summary className={`cursor-pointer font-medium text-teal-800 ${large ? "text-lg" : "text-sm"}`}>Book appointment now (optional)</summary>
      <div className={`mt-3 ${large ? "grid grid-cols-2 gap-3" : "flex flex-wrap gap-2 items-end"}`}>
        <label className={label}>Date<input type="date" name="apptDate" defaultValue={today} min={today} className={field} /></label>
        <label className={label}>Time<input type="time" name="apptTime" step={900} className={field} /></label>
        <label className={label}>Length<select name="apptMinutes" defaultValue="90" className={field}>
          <option value="60">1 hr</option><option value="90">1.5 hr</option><option value="120">2 hr</option></select></label>
        <label className={label}>Rep<select name="apptRepId" defaultValue="" className={field}>
          <option value="">No rep yet (assign later)</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
        <label className={`${label} ${large ? "col-span-2" : "grow"}`}>Appointment notes<input name="apptNotes" placeholder="Gate code, best way in…" className={`${field} w-full`} /></label>
      </div>
      <p className="mt-2 text-xs text-slate-500">Pick a time to book it. Leave the time empty to just save the lead.{" "}
        <a href="/calendar/map" target="_blank" className="text-violet-700 underline">Open the appointment map</a> in a new tab to see where reps already are that day.</p>
    </details>
  );
}
