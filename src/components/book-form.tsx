import { TimeSelect } from "./time-select";
import { pickableReps } from "@/lib/rep-pick";
import { bookAction } from "@/app/(app)/leads/actions";
import { LiveBookingMap } from "./live-booking-map";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

/** Book a sales appointment for a deal. `reps` are the people who run appointments. */
export function BookForm({ opportunityId, reps, defaultRepId, back, defaultDate, showMap = false }: { opportunityId: string; reps: { id: string; name: string; sales?: boolean; me?: boolean }[]; defaultRepId?: string | null; back: string; defaultDate?: string; showMap?: boolean }) {
  const tomorrow = defaultDate ?? new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  return (
    <form action={bookAction} className="flex flex-wrap gap-2 items-end">
      <input type="hidden" name="opportunityId" value={opportunityId} />
      <input type="hidden" name="back" value={back} />
      <label className="text-xs text-slate-600">Date<input type="date" name="date" defaultValue={tomorrow} required className={`${input} block`} /></label>
      <label className="text-xs text-slate-600">Time<TimeSelect name="time" defaultValue="10:00" required className={`${input} block`} /></label>
      <label className="text-xs text-slate-600">Length<select name="minutes" defaultValue="90" className={`${input} block`}>
        <option value="60">1 hr</option><option value="90">1.5 hr</option><option value="120">2 hr</option></select></label>
      <label className="text-xs text-slate-600">Rep<select name="repId" defaultValue={defaultRepId ?? ""} className={`${input} block`}>
        <option value="">No rep yet</option>{pickableReps(reps, defaultRepId).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label className="text-xs text-slate-600 grow">Notes<input name="notes" placeholder="Gate code, what they want..." className={`${input} block w-full`} /></label>
      <button className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white">Book</button>
      {showMap && <LiveBookingMap leadId={opportunityId} dateField="date" />}
    </form>
  );
}
