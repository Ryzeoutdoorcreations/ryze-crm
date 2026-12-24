import Link from "next/link";
import type { homeWatch } from "@/lib/home-board";

type Watch = NonNullable<Awaited<ReturnType<typeof homeWatch>>>;
const Count = ({ n, tone }: { n: number; tone: string }) => <span className={`grid h-9 min-w-9 shrink-0 place-items-center rounded-xl px-2 font-bold tabular-nums ${tone}`}>{n}</span>;

/** Crews on jobs today and approvals waiting, under the company scoreboard. Approvals open to a list; each goes to where it's decided. */
export function HomeWatch({ w }: { w: Watch }) {
  const crews = (
    <><Count n={w.crews} tone="bg-violet-100 text-violet-800" />
      <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{w.crews === 1 ? "Crew" : "Crews"} on jobs today</span>
        <span className="block text-sm text-slate-500">{w.jobs ? `${w.jobs} ${w.jobs === 1 ? "job" : "jobs"}, ${w.finished} finished` : "No crews booked today"}</span></span></>);
  const row = "flex min-h-14 items-center gap-3 px-4 py-3";
  return (
    <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
      {w.crewsHref ? <Link href={w.crewsHref} className={row}>{crews}<span aria-hidden className="text-slate-400">›</span></Link> : <div className={row}>{crews}</div>}
      {w.approvals.length ? (
        <details className="group">
          <summary className={`${row} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><Count n={w.approvals.length} tone="bg-red-100 text-red-800" />
            <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{w.approvals.length === 1 ? "Approval" : "Approvals"} waiting</span>
              <span className="block truncate text-sm text-slate-500">{[...new Set(w.approvals.map((a) => a.what))].join(", ")}</span></span>
            <span aria-hidden className="text-slate-400 transition group-open:rotate-90">›</span></summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100 pl-4">{w.approvals.map((a) => (
            <li key={a.key}><Link prefetch={false} href={a.href} className="flex items-center gap-3 py-3 pr-4"><span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{a.what}</span>
              <span className="block truncate text-sm text-slate-500">{a.who}</span></span><span aria-hidden className="text-slate-400">›</span></Link></li>))}</ul>
        </details>
      ) : <div className={row}><Count n={0} tone="bg-slate-100 text-slate-600" /><span className="font-medium text-slate-900">No approvals waiting</span></div>}
    </div>
  );
}
