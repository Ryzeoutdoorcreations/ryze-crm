"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

/**
 * 📞 Call that counts (Ron + David, 2026-12-10). Tapping it opens the phone's dialer like before, and also logs a try on the
 * customer's open lead (POST /api/leads/call, sent as a beacon so it survives the dialer taking over). With `onOutcome`,
 * a small sheet then asks how the call went (no answer, voicemail, talked); the answer fills in that same try. Skip keeps it as "Called".
 */
const OUTCOMES: [string, string][] = [["no_answer", "No answer"], ["voicemail", "Left a voicemail"], ["talked", "Talked, follow up later"]];
/** Bad data (Ron, 2026-12-11): wrong or disconnected number, fake info. Closes the lead to Not interested, reason "Bad data". */
const BAD_DATA: [string, string, string] = ["bad_data", "Bad data", "Wrong or disconnected number, fake info. Moves to Not interested."];

export function CallButton({ phone, customerId, opportunityId, name, className, children, onOutcome }: {
  phone: string; customerId?: string; opportunityId?: string; name?: string; className?: string; children?: ReactNode;
  onOutcome?: (opportunityId: string, outcome: string) => Promise<void> }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();

  function tapped() {
    const body = JSON.stringify({ opportunityId, customerId });
    const sent = typeof navigator !== "undefined" && navigator.sendBeacon?.("/api/leads/call", new Blob([body], { type: "application/json" }));
    if (!sent) fetch("/api/leads/call", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
    if (onOutcome && opportunityId) setAsking(true);
  }
  function pick(outcome: string | null) {
    setAsking(false);
    start(async () => {
      if (outcome && opportunityId && onOutcome) await onOutcome(opportunityId, outcome);
      else router.refresh();
    });
  }

  return (
    <>
      <a href={`tel:${phone}`} draggable={false} onClick={tapped} aria-busy={pending} className={className}>{children ?? "📞 Call"}</a>
      {asking && (
        <div role="dialog" aria-modal="true" aria-label="How did the call go?">
          <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={() => pick(null)} />
          <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">How did the call{name ? ` with ${name}` : ""} go?</h3>
            <p className="text-sm text-slate-600">The call already counts as a try. Pick what happened so the card lands in the right column.</p>
            <div className="grid gap-2">
              {OUTCOMES.map(([k, label]) => (
                <button key={k} type="button" onClick={() => pick(k)} className="rounded-lg border border-slate-300 px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-50">{label}</button>
              ))}
              <button type="button" onClick={() => pick(BAD_DATA[0])} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-left text-sm font-medium text-red-800 hover:bg-red-100">
                🚫 {BAD_DATA[1]}<span className="block text-xs font-normal text-red-700">{BAD_DATA[2]}</span></button>
            </div>
            <button type="button" onClick={() => pick(null)} className="w-full rounded-lg px-3 py-2 text-sm text-slate-500">Skip (just count the call)</button>
          </div>
        </div>
      )}
    </>
  );
}
