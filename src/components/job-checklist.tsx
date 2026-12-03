"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveOrQueue } from "@/lib/offline/sync";
import { useOutbox } from "@/components/offline/offline-status";

export type ChecklistStepView = { id: string; name: string; who: string; kind: string; help: string | null; done: boolean; automatic: boolean; autoNote: string | null;
  doneLine: string | null };

/** The job's checklist. mode "office" can tick everything; "crew" only crew steps. */
export function JobChecklist({ jobId, steps: fromServer, mode, checkIns, lastCheckIn, afterPhotos }: { jobId: string; steps: ChecklistStepView[]; mode: "office" | "crew" | "view";
  checkIns: number; lastCheckIn: string | null; afterPhotos: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  // Ticks made with no signal wait on the phone: show them ticked (with a note) until they upload.
  const waiting = new Map(useOutbox().filter((i) => i.kind === "step" && i.payload.jobId === jobId).map((i) => [String(i.payload.stepId), i]));
  const steps = fromServer.map((s) => (waiting.has(s.id) ? { ...s, done: waiting.get(s.id)!.payload.done === true } : s));
  const done = steps.filter((s) => s.done).length;
  const firstOpen = steps.findIndex((s) => !s.done);

  const toggle = (s: ChecklistStepView) => start(async () => {
    setMsg(null);
    const r = await saveOrQueue("step", { jobId, stepId: s.id, done: !s.done }, `${s.done ? "Untick" : "Tick"}: ${s.name}`, `step:${jobId}:${s.id}`);
    if (r.status === "error") setMsg({ error: r.error });
    else if (r.status === "sent") { if (r.data?.moved) setMsg({ ok: `Moved the job to ${r.data.moved}.` }); router.refresh(); }
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${(done / Math.max(1, steps.length)) * 100}%` }} /></div>
        <span className="text-sm tabular-nums text-slate-600">{done} of {steps.length}</span>
      </div>
      {msg?.ok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-1.5 text-sm text-green-900">{msg.ok}</p>}
      {msg?.error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-1.5 text-sm text-red-800">{msg.error}</p>}
      <ul className="divide-y divide-slate-100">
        {steps.map((s, i) => {
          const canTick = !s.automatic && (mode === "office" || (mode === "crew" && s.who === "crew"));
          const extra = s.kind === "checkins" ? `${checkIns} check-in${checkIns === 1 ? "" : "s"}${lastCheckIn ? `, last ${lastCheckIn}` : ""}`
            : s.kind === "photos" ? `${afterPhotos} After photo${afterPhotos === 1 ? "" : "s"}` : null;
          return (
            <li key={s.id} className={`flex items-start gap-3 py-2.5 ${i === firstOpen ? "bg-violet-50/60 -mx-2 px-2 rounded-lg" : ""}`}>
              <button type="button" disabled={!canTick || busy} onClick={() => toggle(s)} aria-pressed={s.done} aria-label={`${s.done ? "Untick" : "Tick"} ${s.name}`}
                className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold ${s.done ? "border-green-500 bg-green-500 text-white" : "border-slate-300 bg-white text-transparent"} ${canTick ? "hover:border-green-500" : "cursor-default"} disabled:opacity-90`}>✓</button>
              <div className="min-w-0 flex-1 text-sm">
                <p className={`font-medium ${s.done ? "text-slate-500" : "text-slate-900"}`}>{s.name}
                  <span className="ml-2 align-middle rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-slate-500">{s.who === "crew" ? "Crew leader" : "PM"}</span></p>
                {waiting.has(s.id) && <p className="text-xs text-amber-800">{waiting.get(s.id)!.failed ? `⚠ Didn't upload: ${waiting.get(s.id)!.failed}` : "⬆ Saved on this phone · uploads when you have signal"}</p>}
                {s.done && s.doneLine && !waiting.has(s.id) && <p className="text-xs text-green-700">{s.doneLine}</p>}
                {!s.done && s.autoNote && <p className="text-xs text-slate-500">{s.autoNote}</p>}
                {extra && <p className="text-xs text-slate-600">{extra}</p>}
                {!s.done && s.help && i === firstOpen && <p className="text-xs text-slate-500">{s.help}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
