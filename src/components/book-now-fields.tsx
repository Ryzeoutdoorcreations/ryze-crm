import { TimeSelect } from "./time-select";
import { pickableReps } from "@/lib/rep-pick";
import { LiveBookingMap } from "./live-booking-map";
import { OpenSlotsPicker } from "./slots/open-slots-picker";

/**
 * Optional "book it now" fields inside a lead form. Leaving the time empty saves the lead without an appointment.
 * Field names start with appt so they don't mix with the lead's own fields.
 */
export function BookNowFields({ reps, large = false, open = false, date, time, slots = false, selfOnly = false, area }: { /** Open slots board to start on ("tucson"), else it follows the city */ area?: string; reps: { id: string; name: string; sales?: boolean; me?: boolean }[]; /** Sales Reps: the appointment is always theirs (no rep picker) */ selfOnly?: boolean; large?: boolean; open?: boolean; date?: string; time?: string; /** Show the Open slots picker */ slots?: boolean }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const field = large ? "w-full rounded-lg border border-slate-300 px-4 py-3 text-lg" : "w-full rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm block";
  const label = large ? "block text-sm font-medium text-slate-700" : "text-xs text-slate-600";
  return (
    <details data-tour="book-now" open={open || !!time} className={`min-w-0 rounded-lg border border-teal-200 bg-teal-50/50 ${large ? "p-4" : "p-3"} sm:col-span-3`}>
      <summary className={`cursor-pointer font-medium text-teal-800 ${large ? "text-lg" : "text-sm"}`}>Book appointment now (optional)</summary>
      {slots && <div className="mt-3"><OpenSlotsPicker large={large} area={area} /></div>}
      <div className={`mt-3 ${large ? "grid grid-cols-2 gap-3" : "grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-end"}`}>
        <label className={label}>Date<input type="date" name="apptDate" defaultValue={date && date >= today ? date : today} min={today} className={field} /></label>
        <label className={label}>Time<TimeSelect name="apptTime" defaultValue={time} className={field} /></label>
        <label className={label}>Length<select name="apptMinutes" defaultValue="90" className={field}>
          <option value="60">1 hr</option><option value="90">1.5 hr</option><option value="120">2 hr</option></select></label>
        {selfOnly ? <div className={label}>Rep<span className={`${field} border-transparent bg-transparent text-slate-900`}>You</span></div> : <label className={label}>Rep<select name="apptRepId" defaultValue="" className={field}>
          <option value="">No rep yet (assign later)</option>{pickableReps(reps).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
        <label className={`${label} col-span-2 ${large ? "" : "sm:grow"}`}>Appointment notes<input name="apptNotes" placeholder="Gate code, best way in…" className={`${field} w-full`} /></label>
      </div>
      <p className="mt-2 text-xs text-slate-500">{slots ? "Tap an open slot above, or pick a date and time here." : "Pick a time to book it."} Leave the time empty to just save the lead.</p>
      {slots ? (
        // The Open slots box covers picking a time, so the map is one tap away instead of filling the phone screen.
        <details className="mt-3 min-w-0">
          <summary className={`cursor-pointer font-medium text-teal-800 ${large ? "text-base" : "text-sm"}`}>🗺️ Map of appointments that day</summary>
          <div className="mt-2"><LiveBookingMap dateField="apptDate" /></div>
        </details>
      ) : <div className="mt-3"><LiveBookingMap dateField="apptDate" /></div>}
    </details>
  );
}
