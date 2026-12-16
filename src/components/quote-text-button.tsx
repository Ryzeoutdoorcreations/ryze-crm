"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { prepareQuoteText, textQuote } from "@/app/(app)/quotes/actions";

/**
 * 💬 Text to customer on a quote (David 2026-12-16). A bottom sheet (centered on iPad/desktop) with the message, editable,
 * and the proposal link added on its own line at the end. Two ways out:
 *  - "Send from Ryze's text line": GoHighLevel, when it's connected and on; it shows in the customer's text conversation.
 *  - "Text from my phone": opens the rep's own Messages app with the text filled in (like Call uses the rep's own phone).
 * Either one marks the quote sent, the same as emailing it.
 */
export function QuoteTextButton({ quoteId, phone, defaultMessage, ryzeLine, optedOut, label, className }: {
  quoteId: string; phone: string | null; defaultMessage: string; ryzeLine: boolean; optedOut: boolean; label: string; className: string }) {
  const router = useRouter();
  const [message, setMessage] = useState(defaultMessage);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const lineOk = ryzeLine && !optedOut;

  function fromMyPhone() {
    setError(null);
    start(async () => {
      const r = await prepareQuoteText(quoteId, message);
      if ("error" in r) return setError(r.error);
      // iPhone/iPad (and Mac) want "&body=", everything else "?body=".
      const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
      document.querySelector<HTMLDetailsElement>('[data-testid="text-quote"]')?.removeAttribute("open");
      window.location.href = `sms:${r.phone}${apple ? "&" : "?"}body=${encodeURIComponent(r.body)}`;
      setTimeout(() => router.refresh(), 800);
    });
  }

  return (
    <details className="confirm-pop" data-testid="text-quote">
      <summary className={`${className} cursor-pointer`}>💬 {label}</summary>
      <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
        <p className="text-base font-semibold text-slate-900">Text the proposal</p>
        {!phone ? (
          <p className="mt-2 text-slate-600">This customer has no phone number on file. Add one on their page, then come back to text the link.</p>
        ) : (
          <form action={textQuote} onSubmit={(e) => { const d = e.currentTarget.closest("details"); setTimeout(() => d?.removeAttribute("open"), 0); }} className="mt-2 space-y-3">
            <input type="hidden" name="quoteId" value={quoteId} />
            <p className="text-slate-500">To <b className="text-slate-800">{phone}</b></p>
            <label className="block text-xs font-medium text-slate-600">Message
              <textarea name="message" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={600}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm" />
            </label>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">🔗 The link to their proposal is added on its own line at the end.</p>
            {optedOut && ryzeLine && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">They texted STOP to Ryze&apos;s line, so only your own phone can text them.</p>}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
            {lineOk && <button disabled={pending} className="block min-h-11 w-full rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">Send from Ryze&apos;s text line</button>}
            <button type="button" onClick={fromMyPhone} disabled={pending}
              className={`block min-h-11 w-full rounded-lg px-4 py-2.5 text-sm font-medium disabled:opacity-50 ${lineOk ? "border border-slate-300 text-slate-800" : "bg-violet-700 text-white"}`}>
              {pending ? "Opening…" : "📱 Text from my phone"}</button>
            <p className="text-xs text-slate-400">{lineOk ? "Ryze's line keeps the text in their conversation in RyzeOS. Your phone opens Messages with the text filled in for you to send." : "Opens Messages on your phone with the text filled in, ready for you to send."}</p>
          </form>
        )}
      </div>
    </details>
  );
}
