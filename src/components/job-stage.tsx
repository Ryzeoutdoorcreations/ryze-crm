"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveJobStageAction } from "@/app/(app)/jobs/actions";

export type StageOpt = { id: string; name: string; color: string; ask?: string };

/** Change a job's stage in one click: a coloured dropdown, plus (on the job page) a "next stage" button. */
export function JobStage({ jobId, stageId, stages, showNext }: { jobId: string; stageId: string | null; stages: StageOpt[]; showNext?: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(stageId ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const idx = stages.findIndex((s) => s.id === current);
  // "Next" skips On Hold and the lost stage: those are chosen on purpose from the dropdown.
  const next = stages.slice(idx + 1).find((s) => !s.ask);
  const color = stages[idx]?.color ?? "#64748b";
  const move = (to: string) => {
    const target = stages.find((s) => s.id === to);
    if (!target || to === current) return;
    let reason: string | undefined;
    if (target.ask) { const r = window.prompt(target.ask); if (r === null) return; reason = r; }
    const before = current;
    setCurrent(to); setError(null);
    start(async () => {
      const res = await moveJobStageAction(jobId, to, reason);
      if (res.error) { setCurrent(before); setError(res.error); } else router.refresh();
    });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <select value={current} disabled={pending} onChange={(e) => move(e.target.value)} aria-label="Stage"
        className="rounded-full border-0 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60" style={{ background: color }}>
        {!current && <option value="">No stage</option>}
        {stages.map((s) => <option key={s.id} value={s.id} className="bg-white text-slate-900">{s.name}</option>)}
      </select>
      {showNext && next && (
        <button type="button" disabled={pending} onClick={() => move(next.id)}
          className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">Move to {next.name} →</button>
      )}
      {pending && <span className="text-xs text-slate-500">Saving…</span>}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
