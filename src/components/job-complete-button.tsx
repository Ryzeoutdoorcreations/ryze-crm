"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeJobAction } from "@/app/(app)/projects/actions";
import { SignaturePad } from "@/components/punch-list";

/** Big green "Job complete" for the crew leader on My jobs. */
export function JobCompleteButton({ jobId, customerName, missing, openPunch, openChangeOrders = [], signed, done }: { jobId: string; customerName: string; missing: string[]; openPunch: number;
  openChangeOrders?: number[]; signed: boolean; done: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const [signing, setSigning] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const finish = () => start(async () => {
    setAsk(false); setMsg(null);
    const r = await completeJobAction(jobId);
    setMsg(r); router.refresh();
  });

  if (done) return <p className="rounded-lg bg-green-50 border border-green-200 px-3 py-2.5 text-sm font-medium text-green-800">🏁 Job complete{signed ? " · customer signed off" : ""}</p>;
  const blocked = missing.length > 0 || openPunch > 0 || openChangeOrders.length > 0;
  return (
    <div className="space-y-2">
      <button type="button" disabled={busy} onClick={() => (blocked ? setMsg({ error: "" }) : signed ? finish() : setAsk(true))}
        className={`w-full rounded-xl py-3.5 text-base font-semibold text-white ${blocked ? "bg-slate-400" : "bg-green-600 active:bg-green-700"} disabled:opacity-60`}>
        {busy ? "Finishing…" : "🏁 Job complete"}</button>
      {(blocked && msg) || (blocked && !msg) ? (
        <ul className="text-sm text-slate-600 space-y-0.5">
          <li className="font-medium text-slate-700">Before you can finish:</li>
          {missing.length > 0 && <li>📷 Add the After photos: {missing.join(", ")}</li>}
          {openPunch > 0 && <li>🛠️ Fix the {openPunch} open punch item{openPunch === 1 ? "" : "s"}</li>}
          {openChangeOrders.length > 0 && <li>📝 Do the change order work and tick it done: {openChangeOrders.map((n) => `#${n}`).join(", ")}</li>}
        </ul>
      ) : null}
      {ask && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 space-y-2">
          <p className="text-sm font-medium text-violet-900">Walk the job with the customer, then have them sign off.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setAsk(false); setSigning(true); }} className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">✍️ Customer signs now</button>
            <button type="button" onClick={finish} className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700">Customer isn&apos;t here, finish anyway</button>
            <button type="button" onClick={() => setAsk(false)} className="px-2 text-sm text-slate-500">Cancel</button>
          </div>
        </div>
      )}
      {msg?.error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{msg.error}</p>}
      {msg?.ok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-1.5 text-sm text-green-900">{msg.ok}</p>}
      {signing && <SignaturePad jobId={jobId} defaultName={customerName} onClose={(m) => { setSigning(false); if (m) finish(); }} />}
    </div>
  );
}
