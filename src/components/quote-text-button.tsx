"use client";
import { useState } from "react";
import { textQuote } from "@/app/(app)/quotes/actions";

/**
 * 💬 Text to customer on a quote (David 2026-12-16). A bottom sheet (centered on iPad/desktop) with the message, editable,
 * and the proposal link added on its own line at the end. It only sends from Ryze's text line (GoHighLevel), never the
 * rep's own phone (David 2026-12-16), so every quote text shows in the customer's text conversation in RyzeOS.
 * Sending marks the quote sent, the same as emailing it.
 */
export function QuoteTextButton({ quoteId, phone, defaultMessage, ryzeLine, optedOut, name, label, className }: {
  quoteId: string; phone: string | null; defaultMessage: string; ryzeLine: boolean; optedOut: boolean; name: string; label: string; className: string }) {
  const [message, setMessage] = useState(defaultMessage);
  const blocked = !phone ? "This customer has no phone number on file. Add one on their page, then come back to text the link."
    : !ryzeLine ? "Texting isn't connected right now, so the quote can't be texted. Email it instead, or ask the office to check HighLevel in Settings › Integrations."
    : optedOut ? `${name} texted STOP to Ryze's line, so texts to them are blocked. Email the quote instead.` : null;

  return (
    <details className="confirm-pop" data-testid="text-quote">
      <summary className={`${className} cursor-pointer`}>💬 {label}</summary>
      <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
        <p className="text-base font-semibold text-slate-900">Text the proposal</p>
        {blocked ? <p className="mt-2 text-slate-600">{blocked}</p> : (
          <form action={textQuote} onSubmit={(e) => { const d = e.currentTarget.closest("details"); setTimeout(() => d?.removeAttribute("open"), 0); }} className="mt-2 space-y-3">
            <input type="hidden" name="quoteId" value={quoteId} />
            <p className="text-slate-500">To <b className="text-slate-800">{phone}</b> from Ryze&apos;s text line</p>
            <label className="block text-xs font-medium text-slate-600">Message
              <textarea name="message" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={600}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm" />
            </label>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">🔗 The link to their proposal is added on its own line at the end.</p>
            <button className="block min-h-11 w-full rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white">Send text</button>
            <p className="text-xs text-slate-400">It shows in their text conversation in RyzeOS, and their replies come to the 📱 Texts inbox.</p>
          </form>
        )}
      </div>
    </details>
  );
}
