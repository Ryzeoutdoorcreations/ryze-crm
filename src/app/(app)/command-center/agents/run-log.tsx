import type { AgentRun } from "@prisma/client";

const RUN_STATUS: Record<string, string> = {
  ok: "bg-emerald-100 text-emerald-800", skipped: "bg-slate-100 text-slate-700", refused: "bg-amber-100 text-amber-900",
  rejected: "bg-red-100 text-red-800", error: "bg-red-100 text-red-800", running: "bg-violet-100 text-violet-800",
};
const money = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

/** Every run attempt, refusals included: when, which agent, result, model, cost, time and why. */
export function RunLog({ runs, showAgent, timeZone }: { runs: AgentRun[]; showAgent?: boolean; timeZone: string }) {
  const when = (d: Date) => d.toLocaleString("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-900">Run log</h2>
      <p className="text-xs text-slate-500">Every attempt, including refusals. Mock previews cost nothing.</p>
      {runs.length === 0 ? <p className="mt-2 text-sm text-slate-600">No runs yet.</p> : (
        <ul className="mt-2 divide-y divide-slate-100">
          {runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
              <span className="w-28 shrink-0 text-slate-500">{when(r.startedAt)}</span>
              {showAgent && <span className="font-medium uppercase text-slate-900">{r.agentKey}</span>}
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${RUN_STATUS[r.status] ?? ""}`}>{r.status}</span>
              <span className="text-slate-600">{r.mocked ? "mock, no AI" : r.model} · {money(r.costMicros)} · {r.ms} ms</span>
              {r.reason && <span className="basis-full text-xs text-slate-600">{r.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
