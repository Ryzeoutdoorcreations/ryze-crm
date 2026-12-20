import { repAlertConfig } from "@/lib/rep-alerts";
import { saveRepAlerts, testRepAlert } from "./actions";

const input = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm";

/** Settings › Automations: phone alerts for reps when they get an appointment, and the morning summary (src/lib/rep-alerts.ts). */
export async function RepAlertsSection({ canEdit }: { canEdit: boolean }) {
  const cfg = await repAlertConfig();
  return (
    <section id="rep-alerts" className="scroll-mt-20 space-y-3">
      <h2 className="pt-2 text-lg font-semibold text-slate-900">Appointment alerts for reps</h2>
      <p className="text-sm text-slate-600">Reps get these on their phone (the RyzeOS app, or RyzeOS on the Home Screen with notifications on) and in their 🔔.
        Nobody is alerted about a change they made themselves, and test customers are skipped.</p>
      <form action={saveRepAlerts} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <fieldset disabled={!canEdit} className="space-y-3 min-w-0">
          <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name="onAssign" defaultChecked={cfg.onAssign} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">When a rep is assigned to an appointment</b><span className="block text-sm text-slate-600">Booked with them, assigned the night before, or moved over from another rep. Shows the time, customer and city.</span></span></label>
          <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name="onMove" defaultChecked={cfg.onMove} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">When one of their appointments moves to a new time</b><span className="block text-sm text-slate-600">Including when the customer picks a new time from the confirm link.</span></span></label>
          <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name="morning" defaultChecked={cfg.morning} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">Morning summary of the day&apos;s appointments</b><span className="block text-sm text-slate-600">One alert listing each appointment in order. Reps with nothing that day get nothing. Shadowing reps get it too.</span></span></label>
          <label className="block max-w-48 text-sm text-slate-700">Send the summary at<input type="time" name="morningAt" defaultValue={cfg.morningAt} step={900} className={`${input} mt-1 block w-full`} /></label>
          <p className="text-xs text-slate-500">Arizona time, checked every 15 minutes.</p>
          <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name="startAlert" defaultChecked={cfg.startAlert} className="mt-0.5 h-5 w-5 shrink-0" />
            <span><b className="font-medium">&ldquo;At the house? Tap to start&rdquo; before each sales appointment</b><span className="block text-sm text-slate-600">About 10 to 25 minutes before the booked time, if the rep hasn&apos;t started it yet. Tapping it opens the Start screen, which saves the time and where the phone is.</span></span></label>
        </fieldset>
        {canEdit && <div className="flex flex-wrap gap-2">
          <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
          <button formAction={testRepAlert} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700">Send me a test</button>
        </div>}
      </form>
    </section>
  );
}
