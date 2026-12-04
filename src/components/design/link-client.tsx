"use client";
import { useEffect, useState, useTransition } from "react";
import { CustomerPicker, type PickedCustomer } from "./customer-picker";

type QuoteRow = { id: string; label: string; status: string; hasDesign: boolean; hasBbq?: boolean };

/**
 * "Link to a client" on a Ryze Design Tool pergola: pick the client, then a new quote or one of their open quotes.
 * Saves the design first so the latest change goes with it.
 */
export function LinkClient({ saveNow, search, quotesFor, link, canCreate, kind = "pergola", preset }: {
  saveNow: () => Promise<void>;
  search: (q: string) => Promise<PickedCustomer[]>;
  quotesFor: (customerId: string) => Promise<QuoteRow[]>;
  link: (customerId: string, quoteId: string | null) => Promise<string | void>;
  canCreate: boolean;
  /** Which Design Tool design this is (the wording and which existing design it would replace). */
  kind?: "pergola" | "bbq";
  /** Started from a customer page's Create menu: that client is already picked. */
  preset?: PickedCustomer | null;
}) {
  const what = kind === "bbq" ? "outdoor kitchen" : "pergola";
  const [open, setOpen] = useState(!!preset);
  const [client, setClient] = useState<PickedCustomer | null>(preset ?? null);
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { if (preset) quotesFor(preset.id).then(setQuotes, () => setQuotes([])); }, [preset, quotesFor]);
  const pick = async (c: PickedCustomer) => { setClient(c); setQuotes(null); setQuotes(await quotesFor(c.id).catch(() => [])); };
  const go = (quoteId: string | null) => start(async () => {
    setErr(null);
    await saveNow();
    const e = await link(client!.id, quoteId);
    if (e) setErr(e);
  });

  return (
    <section className="space-y-3 rounded-2xl border-2 border-violet-300 bg-violet-50 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-900">🔗 {preset ? `Add to ${preset.name}'s quote` : "Link to a client"}</h2>
          <p className="text-xs text-slate-600">{preset ? "When the design is done, pick a new quote or one of their open quotes. It stays a draft until then."
            : <>When the design is done, attach it to a client&apos;s quote. It stays here as a draft until then.</>}</p>
        </div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="min-h-11 shrink-0 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white">Pick client</button>}
      </div>
      {open && !client && <CustomerPicker search={search} onPick={pick} autoFocus />}
      {client && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
            <span className="min-w-0"><span className="block font-semibold text-slate-900">{client.name}</span>{client.sub && <span className="block truncate text-xs text-slate-500">{client.sub}</span>}</span>
            <button type="button" onClick={() => { setClient(null); setQuotes(null); }} className="text-sm font-medium text-violet-700">Change</button>
          </div>
          {quotes === null ? <p className="text-sm text-slate-500">Loading their quotes…</p> : (
            <div className="space-y-2">
              {canCreate && <button type="button" disabled={pending} onClick={() => go(null)}
                className="block min-h-12 w-full rounded-xl bg-violet-700 px-4 text-left text-base font-semibold text-white disabled:opacity-50">{pending ? "Linking…" : `＋ Start a new quote with this ${what}`}</button>}
              {quotes.map((q) => (
                <button key={q.id} type="button" disabled={pending} onClick={() => go(q.id)}
                  className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left disabled:opacity-50">
                  <span className="block font-medium text-slate-900">Add to quote {q.label}</span>
                  <span className="block text-xs text-slate-500">{q.status.replace("_", " ")}{(kind === "bbq" ? q.hasBbq : q.hasDesign) ? ` · replaces the ${what} design already on it` : ""}</span>
                </button>))}
              {!quotes.length && !canCreate && <p className="text-sm text-slate-600">This client has no open quotes.</p>}
            </div>)}
        </div>)}
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
    </section>
  );
}
