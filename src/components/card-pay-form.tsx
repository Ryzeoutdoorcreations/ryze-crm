"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/format";

/**
 * The card form on our pay page. The card box itself is the gateway's Hosted Tokenization (its own secure frame), so the
 * card number never passes through RyzeOS: we only get a one-time token, which our server charges.
 *
 * Everything that depends on the gateway's library is in `cardBox` below, so it's the one place to change.
 */
type Box = { tokenize: () => Promise<string>; destroy?: () => void };

declare global { interface Window { HostedTokenization?: new (key: string, opts: Record<string, unknown>) => unknown } }

async function cardBox(script: string, publicKey: string, target: HTMLElement): Promise<Box> {
  if (!window.HostedTokenization) {
    await new Promise<void>((ok, fail) => {
      const s = document.createElement("script");
      s.src = script; s.async = true; s.onload = () => ok(); s.onerror = () => fail(new Error("The secure card box didn't load."));
      document.head.appendChild(s);
    });
  }
  if (!window.HostedTokenization) throw new Error("The secure card box didn't load.");
  const ht = new window.HostedTokenization(publicKey, { target }) as {
    getNonceToken?: () => Promise<unknown>; getToken?: () => Promise<unknown>; destroy?: () => void };
  return {
    async tokenize() {
      const r = await (ht.getNonceToken ?? ht.getToken)!.call(ht);
      const t = typeof r === "string" ? r : (r as { nonce?: string; token?: string; error?: string })?.nonce ?? (r as { token?: string })?.token;
      if (!t) throw new Error((r as { error?: string })?.error || "Please check the card details.");
      return t;
    },
    destroy: () => ht.destroy?.(),
  };
}

export function CardPayForm({ token, back, amount, name, publicKey, script }: { token: string; back: string; amount: number; name: string; publicKey: string; script: string }) {
  const boxEl = useRef<HTMLDivElement>(null);
  const box = useRef<Box | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let gone = false;
    cardBox(script, publicKey, boxEl.current!).then((b) => { if (gone) b.destroy?.(); else { box.current = b; setReady(true); } },
      (e) => setError(`${(e as Error).message} Please refresh the page, or call our office at (480) 431-6497.`));
    return () => { gone = true; box.current?.destroy?.(); };
  }, [script, publicKey]);

  async function pay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !box.current) return;
    setBusy(true); setError("");
    const f = new FormData(e.currentTarget);
    try {
      const card = await box.current.tokenize();
      const res = await fetch("/api/public/pay/charge", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice: token, token: card, name: f.get("name"), zip: f.get("zip") }) });
      const j = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!j.ok) throw new Error(j.error || "Your card wasn't charged. Please try again.");
      location.href = `${back}${back.includes("?") ? "&" : "?"}paid=1`;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay} className="mt-4 space-y-3">
      <label className="block text-sm font-medium text-slate-700">Name on card
        <input name="name" defaultValue={name} required autoComplete="cc-name" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-base" />
      </label>
      <div>
        <p className="text-sm font-medium text-slate-700">Card</p>
        <div ref={boxEl} id="card-box" className="mt-1 min-h-[52px] rounded-xl border border-slate-300 bg-white px-3 py-2" />
      </div>
      <label className="block text-sm font-medium text-slate-700">Billing ZIP code
        <input name="zip" inputMode="numeric" autoComplete="postal-code" maxLength={10} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-base" />
      </label>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button disabled={!ready || busy} className="w-full rounded-xl bg-violet-700 px-6 py-4 text-lg font-semibold text-white shadow-sm active:bg-violet-800 disabled:opacity-60">
        {busy ? "Paying…" : `Pay ${usd(amount, 2)}`}
      </button>
      <p className="text-center text-xs text-slate-500">🔒 Your card number goes straight to our card processor.</p>
      <a href={back} className="block text-center text-sm text-slate-500 underline">Cancel and go back</a>
    </form>
  );
}
