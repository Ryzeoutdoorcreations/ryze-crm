/** Small building blocks shared by the report screens: number tiles, tables and bars. */
import type { ReactNode } from "react";

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "dark" | "green" | "amber" }) {
  const t = tone === "dark" ? "bg-slate-900 text-white" : tone === "green" ? "bg-green-50 ring-1 ring-green-200" : tone === "amber" ? "bg-amber-50 ring-1 ring-amber-200" : "bg-white ring-1 ring-slate-200";
  return (
    <div className={`rounded-2xl px-4 py-3 ${t}`}>
      <p className={`text-xs font-medium uppercase tracking-wide ${tone === "dark" ? "text-white/60" : "text-slate-500"}`}>{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className={`text-xs ${tone === "dark" ? "text-white/70" : "text-slate-500"}`}>{sub}</p>}
    </div>
  );
}

export const Stats = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>;

export function Card({ title, note, children, right }: { title: string; note?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-lg font-semibold text-slate-900">{title}</h2>{note && <p className="text-xs text-slate-500">{note}</p>}</div>
        {right}
      </div>
      {children}
    </section>
  );
}

/** A table that scrolls sideways on a phone instead of squeezing. The first column stays put. */
export function Table({ head, children, foot }: { head: string[]; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500"><tr>
          {head.map((h, i) => <th key={h} className={`whitespace-nowrap px-3 py-2 font-medium ${i === 0 ? "sticky left-0 bg-slate-50 text-left" : "text-right"}`}>{h}</th>)}
        </tr></thead>
        <tbody>{children}</tbody>
        {foot && <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-800">{foot}</tfoot>}
      </table>
    </div>
  );
}

export function Row({ cells, highlight, foot }: { cells: ReactNode[]; highlight?: boolean; foot?: boolean }) {
  return (
    <tr className={foot ? "" : `border-t border-slate-100 ${highlight ? "bg-violet-50 font-medium" : ""}`}>
      {cells.map((c, i) => <td key={i} className={`whitespace-nowrap px-3 py-2 ${i === 0 ? `sticky left-0 text-left ${foot ? "bg-slate-50" : highlight ? "bg-violet-50" : "bg-white"} text-slate-900` : "text-right tabular-nums"}`}>{c}</td>)}
    </tr>
  );
}

export const Empty = ({ cols, text }: { cols: number; text: string }) => <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-500">{text}</td></tr>;

/** Horizontal bars, one per row (e.g. revenue by month). Bars are scaled to the biggest value. */
export function Bars({ rows, format, labelWidth }: { rows: { label: string; value: number; sub?: string; color?: string }[]; format: (n: number) => string; /** wider labels (e.g. objections) */ labelWidth?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!rows.length) return null;
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-sm" style={labelWidth ? { gridTemplateColumns: `minmax(0,${labelWidth}) 1fr auto` } : undefined}>
          <span className="truncate text-slate-600">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${max ? (r.value / max) * 100 : 0}%`, background: r.color ?? "#7c3aed" }} /></span>
          <span className="text-right tabular-nums text-slate-900">{format(r.value)}{r.sub && <span className="ml-1 text-xs text-slate-500">{r.sub}</span>}</span>
        </div>))}
    </div>
  );
}

export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs leading-relaxed text-slate-500">{children}</p>;
