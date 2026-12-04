"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/format";

/**
 * The card form on our pay page. The card fields are the gateway's Hosted Tokenization v0.3 (iframes served by the
 * gateway), so the card number never passes through RyzeOS: we get a one-time nonce, which our server charges.
 * Docs: the gateway's "Hosted Tokenization" page (copied into David's "Patriot API" Google Doc).
 */
type Surcharge = { surcharge: { type: "percent" | "currency"; value: number } | null; binType: "C" | "D" | null };
type CardResult = { nonce: string; expiryMonth: number; expiryYear: number; avsZip?: string; last4?: string; cardType?: string };
type HT = {
  on(e: string, h: (ev: unknown) => void): HT;
  getNonceToken(): Promise<CardResult>;
  getSurcharge(): Promise<Surcharge>;
  getData(): Promise<{ result?: { avsZip?: string } }>;
  destroy(): void;
};
declare global { interface Window { HostedTokenization?: new (key: string, opts: Record<string, unknown>) => HT } }

// Two rows: card number across the top, then expiry, security code and ZIP side by side (fits a phone).
const input = "border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;font-size:16px;color:#0f172a;background:#fff;width:100%;box-sizing:border-box;min-width:0";
const STYLES = {
  container: "display:flex;flex-wrap:wrap;gap:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
  cardContainer: "flex:1 1 100%;min-width:0",
  expiryContainer: "flex:2 1 0;min-width:0;display:flex;align-items:flex-end;gap:4px",
  expiryMonth: input, expiryYear: input,
  expirySeparator: "color:#64748b;padding-bottom:10px",
  cvv2Container: "flex:1 1 0;min-width:0",
  avsZipContainer: "flex:1.2 1 0;min-width:0",
  card: input, cvv2: input, avsZip: input,
  labels: "color:#334155;font-size:14px;font-weight:500",
  fieldErrors: "color:#b91c1c;font-size:13px",
  labelType: "static-top",
};

function loadScript(src: string) {
  if (window.HostedTokenization) return Promise.resolve();
  return new Promise<void>((ok, fail) => {
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onload = () => ok(); s.onerror = () => fail(new Error("The secure card form didn't load."));
    document.head.appendChild(s);
  });
}

const NAMES: Record<string, string> = { card: "number", expiryMonth: "expiration month", expiryYear: "expiration year", cvv2: "security code", avsZip: "ZIP code" };
const why = (e: unknown) => {
  const f = (e as { fieldErrors?: string[] })?.fieldErrors;
  if (f?.length) return `Please check the card ${f.map((x) => NAMES[x] ?? x).join(", ")}.`;
  return (e as Error)?.message || "Please check the card details.";
};

export function CardPayForm({ token, back, amount, name, publicKey, script, consent }: { token: string; back: string; amount: number; name: string; publicKey: string; script: string; consent?: string | null }) {
  const boxEl = useRef<HTMLDivElement>(null);
  const ht = useRef<HT | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fee, setFee] = useState<{ amount: number; text: string } | null>(null); // a card fee the gateway adds, shown before charging
  const [feeChecked, setFeeChecked] = useState(false);

  useEffect(() => {
    let gone = false;
    loadScript(script).then(() => {
      if (gone || !window.HostedTokenization) return;
      const h = new window.HostedTokenization(publicKey, { target: boxEl.current, showZip: true, requireCvv2: true, showFieldErrors: false, styles: STYLES });
      h.on("ready", () => setReady(true));
      // A different card can mean a different fee: check again before paying.
      h.on("change", () => { setFee(null); setFeeChecked(false); });
      ht.current = h;
      setTimeout(() => { if (!gone) setReady(true); }, 4000); // in case "ready" fired before we listened
    }).catch((e) => setError(`${(e as Error).message} Please refresh the page, or call our office at (480) 431-6497.`));
    return () => { gone = true; ht.current?.destroy(); ht.current = null; };
  }, [script, publicKey]);

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const h = ht.current;
    if (busy || !h) return;
    setBusy(true); setError("");
    const f = new FormData(e.currentTarget);
    try {
      if (!feeChecked) {
        // The gateway adds any mandatory card fee itself; the customer must see it before paying.
        const sc = (await h.getSurcharge()).surcharge;
        setFeeChecked(true);
        const extra = sc && sc.value > 0 ? Math.round((sc.type === "percent" ? amount * sc.value / 100 : sc.value) * 100) / 100 : 0;
        if (extra > 0) {
          setFee({ amount: extra, text: sc!.type === "percent" ? `${sc!.value}% card fee` : "card fee" });
          setBusy(false);
          return; // the next tap pays
        }
      }
      const card = await h.getNonceToken();
      const zip = card.avsZip ?? (await h.getData().catch(() => ({ result: undefined }))).result?.avsZip;
      const res = await fetch("/api/public/pay/charge", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice: token, nonce: card.nonce, expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, zip, name: f.get("name"),
          consent: consent && f.get("consent") ? consent : undefined }) });
      const j = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!j.ok) throw new Error(j.error || "Your card wasn't charged. Please try again.");
      location.href = `${back}${back.includes("?") ? "&" : "?"}paid=1`;
    } catch (err) {
      setError(why(err));
      setBusy(false);
    }
  }

  const total = Math.round((amount + (fee?.amount ?? 0)) * 100) / 100;
  return (
    <form onSubmit={pay} className="mt-4 space-y-3">
      <label className="block text-sm font-medium text-slate-700">Name on card
        <input name="name" defaultValue={name} required autoComplete="cc-name" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-base" />
      </label>
      <div ref={boxEl} id="card-box" className="min-h-[150px]" />
      {consent && (
        <label className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <input type="checkbox" name="consent" required className="mt-0.5 h-5 w-5 shrink-0 accent-violet-700" />
          <span><span className="font-semibold text-slate-900">Save this card for my final payment.</span> {consent}</span>
        </label>
      )}
      {fee && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          A {fee.text} of {usd(fee.amount, 2)} applies to this card, so the total is {usd(total, 2)}. Tap Pay to confirm.
        </p>
      )}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button disabled={!ready || busy} className="w-full rounded-xl bg-violet-700 px-6 py-4 text-lg font-semibold text-white shadow-sm active:bg-violet-800 disabled:opacity-60">
        {busy ? "Please wait…" : `Pay ${usd(total, 2)}`}
      </button>
      <p className="text-center text-xs text-slate-500">🔒 Your card number goes straight to our card processor.</p>
      <a href={back} className="block text-center text-sm text-slate-500 underline">Cancel and go back</a>
    </form>
  );
}
