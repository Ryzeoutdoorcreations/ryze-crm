"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendCustomerUpdateAction } from "@/app/(app)/projects/actions";

export type UpdateView = { kind: string; label: string; body: string };
export type SentUpdateView = { id: string; label: string; body: string; when: string; channels: string; by: string | null };

/** Project updates for the customer: ones ready to send (editable), then what was sent. */
export function CustomerUpdates({ jobId, pending, sent, canSend, mode, channels, emptyText }: { jobId: string; pending: UpdateView[]; sent: SentUpdateView[]; canSend: boolean;
  mode: string; channels: string; emptyText?: string }) {
  return (
    <div className="space-y-3">
      {pending.map((p) => <PendingUpdate key={p.kind} jobId={jobId} p={p} canSend={canSend} channels={channels} />)}
      {!pending.length && !sent.length && <p className="text-sm text-slate-500">{mode === "off" ? "Customer updates are switched off in Settings > Project checklist."
        : emptyText ?? "Nothing to send yet. An \"Install scheduled\" update is ready once a crew visit is booked, and \"Project complete\" after the walkthrough."}</p>}
      {sent.length > 0 && (
        <ul className="space-y-2">{sent.map((u) => (
          <li key={u.id} className="text-sm border-l-2 border-green-300 pl-3">
            <p className="text-xs text-slate-500"><b className="font-medium text-slate-700">{u.label}</b> · sent by {u.channels} · {u.when}{u.by ? ` · ${u.by}` : " · automatic"}</p>
            <p className="text-slate-700 whitespace-pre-wrap">{u.body}</p>
          </li>))}</ul>
      )}
    </div>
  );
}

function PendingUpdate({ jobId, p, canSend, channels }: { jobId: string; p: UpdateView; canSend: boolean; channels: string }) {
  const router = useRouter();
  const [body, setBody] = useState(p.body);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const send = () => start(async () => {
    const r = await sendCustomerUpdateAction(jobId, p.kind, body);
    setMsg(r); if (!r.error) router.refresh();
  });
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3 space-y-2">
      <p className="text-sm font-medium text-violet-900">Ready to send: {p.label}</p>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} disabled={!canSend} className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" />
      {canSend && <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={send} disabled={busy || !body.trim()} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">{busy ? "Sending…" : `Send ${channels}`}</button>
      </div>}
      {msg?.error && <p className="text-sm text-red-700">{msg.error}</p>}
      {msg?.ok && <p className="text-sm text-green-800">{msg.ok}</p>}
    </div>
  );
}
