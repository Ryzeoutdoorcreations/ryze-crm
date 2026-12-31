import Link from "next/link";
import { ListSearch } from "./list-search";

/** Dot colours for the status label on the right of each row. */
export const DOT = {
  blue: "bg-sky-500", green: "bg-green-600", amber: "bg-amber-500", red: "bg-red-600", gray: "bg-slate-400", violet: "bg-violet-600",
} as const;
export type Dot = keyof typeof DOT;

export type ListRow = {
  /** No href = a row you can read but not open (e.g. a job for someone without production access). */
  id: string; href?: string; name: string;
  /** Small grey bits under the name, joined with a divider (e.g. date | address). */
  sub: (string | null | undefined)[];
  /** dot is a named colour or a hex colour (pipeline stages have their own). */
  status?: { label: string; dot: Dot | `#${string}` } | null;
  /** Small text under the status, such as a total or balance. */
  right?: string | null;
  flag?: string | null;
  /** Overrides the list's icon for this row. */
  icon?: Icon;
  /** A small button at the end of the row, outside the link (e.g. the customer page's quick delete). */
  action?: React.ReactNode;
};

/** A filter chip. Tapping it applies `set` to the page address; tapping it again (when on) applies `unset`. */
export type Chip = { key: string; label: string; on: boolean; set: Record<string, string>; unset?: Record<string, string>; count?: number };

/** "Nov 28" this year, "Nov 28, 2025" before that (Arizona time). */
export function shortDate(d?: Date | string | null) {
  if (!d) return null;
  const tz = "America/Phoenix";
  const year = (x: Date) => x.toLocaleDateString("en-US", { timeZone: tz, year: "numeric" });
  const v = new Date(d);
  return v.toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric", ...(year(v) !== year(new Date()) ? { year: "numeric" } : {}) });
}

export function addressLine(p?: { street1?: string | null; city?: string | null } | null) {
  if (!p) return null;
  return [p.street1, p.city].filter(Boolean).join(", ") || null;
}

export type Icon = keyof typeof ICONS;
const ICONS = {
  person: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" />,
  quote: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  change: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M13 11v6M10 14h6" /></>,
  contract: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 12h6M9.5 18c1-1.5 2-1.5 2.5 0s1.5 1.5 3-.5" /></>,
  po: <><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7" /><circle cx="7" cy="18" r="1.6" /><circle cx="17" cy="18" r="1.6" /></>,
  job: <><path d="M3 21h18M5 21V9l7-5 7 5v12" /><path d="M10 21v-6h4v6" /></>,
  pin: <><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></>,
  deal: <><path d="M4 7h16v12H4z" /><path d="M9 7V5h6v2M4 12h16" /></>,
  invoice: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  service: <><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></>,
  event: <><path d="M5 21V4" /><path d="M5 4h12l-2.5 4L17 12H5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
};

/** One of the list icons on its own (e.g. the item column of the desktop customer page). */
export const ListIcon = ({ icon, className = "h-6 w-6" }: { icon: Icon; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[icon]}</svg>
);

/**
 * The phone-friendly list used for customers, quotes, invoices, jobs, contracts and purchase orders: a search box, filter chips,
 * then one tidy row per record (bold name, a grey line under it, a status with a coloured dot).
 * Tapping a row opens the full record.
 */
export function SimpleList(p: {
  title: string; total: number; base: string; icon: keyof typeof ICONS;
  term: string; placeholder: string;
  chips: Chip[]; params: Record<string, string>;
  heading: string; rows: ListRow[]; page: number; pageSize: number; empty: string;
  /** A button beside the title (e.g. + Add customer). */
  add?: React.ReactNode;
  top?: React.ReactNode; note?: React.ReactNode;
  /** Shown on the right of the list heading (e.g. Sort and date pickers); wraps under it on narrow phones. */
  sort?: React.ReactNode;
}) {
  const href = (o: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ ...p.params, ...o }).filter(([, v]) => v));
    return `${p.base}${q.size ? `?${q}` : ""}`;
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-bold text-slate-900">{p.title} <span className="text-lg font-normal text-slate-400">{p.total.toLocaleString()}</span></h1>
        {p.add}
      </div>
      <ListSearch value={p.term} placeholder={p.placeholder} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        {p.chips.map((c) => (
          <Link key={c.key} href={href({ ...(c.on ? c.unset ?? {} : c.set), page: "" })} scroll={false}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${c.on ? "bg-slate-800 text-white" : "bg-slate-200/80 text-slate-700 hover:bg-slate-300"}`}>
            {c.label}{c.count !== undefined && <span className={c.on ? "text-white/70" : "text-slate-500"}>{c.count}</span>}{c.on && c.unset && <span aria-hidden className="text-white/70">✕</span>}
          </Link>
        ))}
      </div>
      {p.top}
      <section>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1">
          <h2 className="min-w-0 truncate text-sm font-semibold text-slate-500">{p.heading}</h2>
          {p.sort && <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">{p.sort}</div>}
        </div>
        <RowList rows={p.rows} icon={p.icon} empty={p.empty} />
      </section>
      {(p.page > 1 || p.page * p.pageSize < p.total) && (
        <div className="flex justify-between text-sm">
          {p.page > 1 ? <Link href={href({ page: String(p.page - 1) })} className="rounded-lg px-3 py-2 text-violet-700 hover:bg-violet-50">← Previous</Link> : <span />}
          {p.page * p.pageSize < p.total && <Link href={href({ page: String(p.page + 1) })} className="rounded-lg px-3 py-2 text-violet-700 hover:bg-violet-50">Next →</Link>}
        </div>
      )}
      {p.note && <p className="text-sm text-slate-500">{p.note}</p>}
    </div>
  );
}

function RowLink({ href, children, grow }: { href?: string; children: React.ReactNode; grow?: boolean }) {
  const cls = `flex items-center gap-3 py-3 ${grow ? "min-w-0 flex-1 pl-4 pr-1" : "px-4"}`;
  if (!href) return <div className={cls}>{children}</div>;
  // Map links open the phone's maps app rather than a page inside RyzeOS.
  if (/^https?:/.test(href)) return <a href={href} target="_blank" rel="noreferrer" className={`${cls} active:bg-slate-100 hover:bg-slate-50`}>{children}</a>;
  return <Link href={href} prefetch={false} className={`${cls} active:bg-slate-100 hover:bg-slate-50`}>{children}</Link>;
}

/** The tidy rows on their own, for pages that show a few records (e.g. a customer's quotes and jobs). */
export function RowList({ rows, icon, empty }: { rows: ListRow[]; icon: Icon; empty?: string }) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {rows.map((r) => (
        <li key={r.id} className={r.action ? "flex items-center" : undefined}>
          <RowLink href={r.href} grow={!!r.action}>
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[r.icon ?? icon]}</svg>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-slate-900">{r.name}</p>
              <p className="truncate text-sm text-slate-500">{r.sub.filter(Boolean).join("  |  ") || " "}</p>
            </div>
            {(r.status || r.right || r.flag) && (
              <div className="max-w-[40%] shrink-0 text-right sm:max-w-none">
                {r.status && <p className="flex items-center justify-end gap-1.5 text-sm text-slate-600"><span className="truncate">{r.status.label}</span><span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${r.status.dot.startsWith("#") ? "" : DOT[r.status.dot as Dot]}`} style={r.status.dot.startsWith("#") ? { background: r.status.dot } : undefined} /></p>}
                {r.right && <p className="text-sm font-medium tabular-nums text-slate-900">{r.right}</p>}
                {r.flag && <p className="text-xs font-medium text-amber-700">{r.flag}</p>}
              </div>
            )}
          </RowLink>
          {r.action && <div className="shrink-0 pr-1.5">{r.action}</div>}
        </li>
      ))}
      {!rows.length && empty && <li className="px-4 py-6 text-center text-sm text-slate-500">{empty}</li>}
    </ul>
  );
}

/** One chip per option for a single URL parameter; tapping the chosen one again clears it. */
export const filterChips = (param: string, current: string, opts: [string, string, number?][]): Chip[] =>
  opts.map(([k, label, count]) => ({ key: `${param}:${k}`, label, count, on: current === k, set: { [param]: k }, unset: { [param]: "" } }));
