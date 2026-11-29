"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendClientTextAction } from "@/app/(app)/texts/actions";

/** "Text client" on the client page, with ready-made messages to start from. */
export function TextBox({ customerId, phone, ready, templates, tile }: { customerId: string; phone: string; ready: boolean; templates: [string, string][];
  /** Show the closed button as one of the customer page's big action tiles; the open box then spans the whole row of tiles. */
  tile?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [sending, start] = useTransition();
  if (!open && tile) return <button type="button" onClick={() => setOpen(true)} className="flex flex-col items-center gap-1 rounded-xl bg-slate-100 py-3 text-sm font-medium text-slate-700 hover:bg-slate-200 active:bg-slate-200">{tile}</button>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-violet-400">💬 Text {phone}</button>;
  return (
    <div className={`w-full space-y-2 rounded-lg border border-slate-200 bg-white p-3 ${tile ? "order-last col-span-full" : "sm:w-[30rem]"}`}>
      {!ready && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Texting turns on once HighLevel is connected (Settings → Integrations).</p>}
      {templates.length > 0 && <div className="flex flex-wrap gap-1">{templates.map(([label, text]) => (
        <button key={label} type="button" onClick={() => setBody(text)} className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs text-slate-700 hover:border-violet-400">{label}</button>))}</div>}
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1000} placeholder="Type a message…" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      <div className="flex items-center gap-2">
        <button type="button" disabled={!body.trim() || sending || !ready} onClick={() => start(async () => {
          const r = await sendClientTextAction(customerId, body);
          if (r.error) setMsg({ text: r.error, bad: true }); else { setMsg({ text: "Sent.", bad: false }); setBody(""); router.refresh(); }
        })} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">{sending ? "Sending…" : "Send text"}</button>
        <button type="button" onClick={() => { setOpen(false); setMsg(null); }} className="text-sm text-slate-500">Close</button>
        <span className="text-xs text-slate-400">{body.length}/1000</span>
        {msg && <span className={`text-sm ${msg.bad ? "text-red-700" : "text-green-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
