import { quoteAlertConfig } from "@/lib/alerts";
import { saveQuoteAlerts, testQuoteAlert } from "./actions";

/** Settings › Automations: team alerts when a customer opens, approves or asks for changes on a quote (src/lib/alerts.ts). */
export async function QuoteAlertsSection({ canEdit }: { canEdit: boolean }) {
  const cfg = await quoteAlertConfig();
  const box = (name: string, on: boolean, title: string, help: string) => (
    <label className="flex items-start gap-2 text-slate-900"><input type="checkbox" name={name} defaultChecked={on} className="mt-0.5 h-5 w-5 shrink-0" />
      <span><b className="font-medium">{title}</b><span className="block text-sm text-slate-600">{help}</span></span></label>
  );
  return (
    <section id="quote-alerts" className="scroll-mt-20 space-y-3">
      <h2 className="pt-2 text-lg font-semibold text-slate-900">Quote alerts for the team</h2>
      <p className="text-sm text-slate-600">Sent to the phone (the RyzeOS app, or RyzeOS on the Home Screen with notifications on) and the 🔔. Tapping one opens the quote.
        The rep on the deal gets them; if a quote has no rep, the Owner, Admins and Sales Managers do. Test customers are skipped.</p>
      <form action={saveQuoteAlerts} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <fieldset disabled={!canEdit} className="space-y-3 min-w-0">
          <p className="text-sm font-semibold text-slate-900">👀 When a client views a quote</p>
          {box("onView", cfg.onView, "The first time the client opens the quote", "Only the client counts: not Present mode, not anyone signed in to RyzeOS, and not text or email link previews.")}
          {box("viewAgain", cfg.viewAgain, "When they come back to it on another day", "At most one alert a day per quote, so refreshing or opening it again the same day doesn't keep pinging the rep.")}
          {box("viewManagers", cfg.viewManagers, "Also send views to the Owner, Admins and Sales Managers", "Off: only the rep hears about views.")}
          <p className="pt-2 text-sm font-semibold text-slate-900">🎉 When a client approves a quote</p>
          {box("onApprove", cfg.onApprove, "When the client signs and approves a quote", "Goes to the rep plus the Owner, Admins and Sales Managers, with the amount and whether it was signed in person.")}
          {box("approveEmail", cfg.approveEmail, "Also email approvals", "Sends the same alert by email too.")}
          <p className="pt-2 text-sm font-semibold text-slate-900">✏️ When a client asks for changes</p>
          {box("onChanges", cfg.onChanges, "When the client taps Request changes", "Goes to the rep plus the Owner, Admins and Sales Managers, by alert and email, with their message.")}
        </fieldset>
        {canEdit && <div className="flex flex-wrap gap-2">
          <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
          <button formAction={testQuoteAlert} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700">Send me a test</button>
        </div>}
      </form>
    </section>
  );
}
