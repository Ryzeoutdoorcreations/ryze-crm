import Link from "next/link";
import { Directions } from "@/components/directions";
import { CallButton } from "@/components/call-button";
import { DOT, ListIcon, type Dot, type Icon } from "@/components/simple-list";

/*
 * The customer page on wide screens (xl, 1280px and up: laptops and desktops), laid out like Jobber's client page:
 * a header with the contact details in two columns, cards for properties, work and billing, and a sidebar with the
 * money, tags, last communication and notes. Phones and iPads keep the tabbed layout in customers/[id]/page.tsx.
 * Everything here is display only; the page passes in the rows and server actions.
 */

const card = "rounded-2xl border border-slate-200 bg-white";
const iconBtn = "grid h-10 w-10 place-items-center rounded-lg border border-slate-300 bg-white text-violet-700 hover:bg-slate-50";
const summary = "list-none [&::-webkit-details-marker]:hidden cursor-pointer";

const Svg = ({ children, className = "h-5 w-5" }: { children: React.ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
);
export const D_ICON = {
  person: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="10" r="3" /><path d="M6.5 18.5a6.5 6.5 0 0 1 11 0" /></>,
  email: <><path d="M3 6h18v12H3z" /><path d="m3 7 9 6 9-6" /></>,
  text: <path d="M4 5h16v11H8l-4 4z" />,
  call: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  pencil: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  pin: <><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2.2" /></>,
  chevron: <path d="m9 6 6 6-6 6" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
};

/** A small menu that opens under its button (no script needed). */
export function Menu({ label, button, items, align = "right" }: { label: string; button: React.ReactNode; items: ({ label: string; href: string; external?: boolean; plain?: boolean } | false | null | undefined)[]; align?: "left" | "right" }) {
  const shown = items.filter(Boolean) as { label: string; href: string; external?: boolean; plain?: boolean }[];
  if (!shown.length) return null;
  return (
    <details className="relative">
      <summary aria-label={label} className={summary}>{button}</summary>
      <div className={`absolute z-30 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg ${align === "right" ? "right-0" : "left-0"}`}>
        {shown.map((i) => i.external
          ? <a key={i.label} href={i.href} target="_blank" rel="noreferrer" className="block px-4 py-2.5 text-sm text-slate-800 hover:bg-slate-50">{i.label}</a>
          : i.plain ? <a key={i.label} href={i.href} className="block px-4 py-2.5 text-sm text-slate-800 hover:bg-slate-50">{i.label}</a>
          : <Link key={i.label} href={i.href} scroll={false} className="block px-4 py-2.5 text-sm text-slate-800 hover:bg-slate-50">{i.label}</Link>)}
      </div>
    </details>
  );
}

/** One label/value line in the header's two-column grid. */
export const InfoRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-3 border-b border-slate-200 py-3 text-[15px]">
    <dt className="text-slate-500">{label}</dt>
    <dd className="min-w-0 break-words text-slate-900">{children}</dd>
  </div>
);
export const linkCls = "font-medium text-violet-700 underline decoration-violet-300 underline-offset-2 hover:decoration-violet-700";

export function DesktopHeader(p: {
  badges: React.ReactNode; name: string; editHref?: string; /** Book a sales appointment for this customer */ bookHref?: string | null; /** Schedule a call/text/visit follow-up */ followHref?: string | null;
  actions: { email?: string | null; textHref?: string | null; unread?: number; phone?: string | null; /** 📞 Call counts as a try on their open lead */ customerId?: string };
  more: Parameters<typeof Menu>[0]["items"]; create: Parameters<typeof Menu>[0]["items"];
  left: React.ReactNode; right: React.ReactNode;
}) {
  return (
    <div className="hidden xl:block">
      <div className="flex items-center gap-3">
        <span className="text-slate-500"><Svg className="h-8 w-8">{D_ICON.person}</Svg></span>
        <div className="flex flex-wrap gap-1.5 text-sm">{p.badges}</div>
        <div className="ml-auto flex items-center gap-2">
          {p.actions.email && <a href={`mailto:${p.actions.email}`} className={iconBtn} title="Email"><Svg>{D_ICON.email}</Svg></a>}
          {p.actions.textHref && <Link href={p.actions.textHref} scroll={false} className={`${iconBtn} relative`} title="Text">
            <Svg>{D_ICON.text}</Svg>{!!p.actions.unread && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-violet-600" aria-label="New texts" />}</Link>}
          {p.actions.phone && <CallButton phone={p.actions.phone} customerId={p.actions.customerId} className={iconBtn}><Svg>{D_ICON.call}</Svg></CallButton>}
          <Menu label="More actions" button={<span className={iconBtn}><Svg>{D_ICON.more}</Svg></span>} items={p.more} />
          {p.followHref && <Link href={p.followHref} className="flex h-10 items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-4 text-sm font-semibold text-violet-700 hover:bg-violet-50"><Svg className="h-4 w-4">{D_ICON.clock}</Svg>Follow-up</Link>}
          {p.bookHref && <Link href={p.bookHref} className="flex h-10 items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-4 text-sm font-semibold text-violet-700 hover:bg-violet-50"><Svg className="h-4 w-4">{D_ICON.calendar}</Svg>Book appointment</Link>}
          <Menu label="Create" button={<span className="flex h-10 items-center gap-1.5 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800"><Svg className="h-4 w-4">{D_ICON.plus}</Svg>Create</span>} items={p.create} />
        </div>
      </div>
      <div className="mt-4 flex items-start justify-between gap-4">
        <h1 className="min-w-0 text-4xl font-bold leading-tight text-slate-900">{p.name}</h1>
        {p.editHref && <Link href={p.editHref} className="rounded-lg p-2 text-violet-700 hover:bg-violet-50" title="Edit contact"><Svg>{D_ICON.pencil}</Svg></Link>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-8">
        <dl>{p.left}</dl>
        <dl>{p.right}</dl>
      </div>
    </div>
  );
}

/** A white card with a big title and an optional round "+" (or other) button on the right. */
export const Card = ({ id, title, count, action, children, flush }: { id?: string; title: string; count?: number; action?: React.ReactNode; children: React.ReactNode; flush?: boolean }) => (
  <section id={id} className={`${card} scroll-mt-20`}>
    <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
      <h2 className="text-xl font-bold text-slate-900">{title}{count !== undefined && count > 0 && <span className="ml-2 text-base font-normal text-slate-400">{count}</span>}</h2>
      {action}
    </div>
    <div className={flush ? "" : "px-6 pb-5"}>{children}</div>
  </section>
);
export const PlusButton = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} scroll={false} className={iconBtn} title={label} aria-label={label}><Svg>{D_ICON.plus}</Svg></Link>
);
export const PlusMenu = ({ label, items }: { label: string; items: Parameters<typeof Menu>[0]["items"] }) => (
  <Menu label={label} button={<span className={iconBtn}><Svg>{D_ICON.plus}</Svg></span>} items={items} />
);

export function PropertiesCard({ properties, addHref }: {
  properties: { id: string; address: string; label: string; nickname?: string | null; billing: boolean; editHref?: string }[]; addHref?: string;
}) {
  return (
    <Card id="properties" title="Properties" count={properties.length} flush
      action={addHref ? <Link href={addHref} className="rounded-lg px-3 py-1.5 text-sm font-medium text-violet-700 hover:bg-violet-50">＋ Add address</Link> : undefined}>
      {properties.length ? (
        <ul className="divide-y divide-slate-200 border-t border-slate-200">{properties.map((pr) => (
          <li key={pr.id} className="flex items-center gap-3 px-6 py-4">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{pr.label}</span>
              {pr.nickname && <span className="block truncate text-sm text-slate-500">{pr.nickname}</span>}</span>
            {pr.billing && properties.length > 1 && <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-medium text-violet-800">Main</span>}
            {pr.editHref && <Link href={pr.editHref} className="rounded-lg px-3 py-1.5 text-sm font-medium text-violet-700 hover:bg-violet-50">Edit</Link>}
            {pr.address && <Directions address={pr.address} className="rounded-lg p-2 text-violet-700 hover:bg-violet-50"><span className="sr-only">Directions</span><Svg>{D_ICON.pin}</Svg></Directions>}
          </li>))}
        </ul>
      ) : <p className="border-t border-slate-200 px-6 py-4 text-sm text-slate-500">No property on file yet.</p>}
    </Card>
  );
}

export type WorkKind = "quote" | "contract" | "change" | "job" | "invoice" | "service";
export type WorkRow = {
  id: string; kind: WorkKind; href?: string; title: string; sub?: string | null;
  dateLabel: string; date: string | null; sort: number;
  status: { label: string; dot: Dot | `#${string}` } | null; amount: string[]; flag?: string | null;
  /** Quick delete (quotes and invoices), at the end of the row. */
  action?: React.ReactNode;
};
export const WORK_KINDS: { kind: WorkKind; label: string; icon: Icon; tint: string }[] = [
  { kind: "quote", label: "Quotes", icon: "quote", tint: "text-rose-500" },
  { kind: "contract", label: "Contracts", icon: "contract", tint: "text-amber-600" },
  { kind: "change", label: "Change orders", icon: "change", tint: "text-orange-600" },
  { kind: "job", label: "Jobs", icon: "job", tint: "text-green-600" },
  { kind: "invoice", label: "Invoices", icon: "invoice", tint: "text-sky-600" },
  { kind: "service", label: "Service", icon: "service", tint: "text-violet-600" },
];

export const StatusPill = ({ status }: { status: WorkRow["status"] }) => status ? (
  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-sm text-slate-700">
    <span className={`h-2 w-2 shrink-0 rounded-full ${status.dot.startsWith("#") ? "" : DOT[status.dot as Dot]}`} style={status.dot.startsWith("#") ? { background: status.dot } : undefined} />
    <span className="truncate">{status.label}</span>
  </span>
) : null;

/** Quotes, contracts, jobs, invoices and service calls in one table, newest first, with chips to show one kind. */
export function WorkOverview({ rows, filter, filterHref, showAllHref, limit, action, top }: {
  rows: WorkRow[]; filter: WorkKind | null; filterHref: (k: WorkKind | null) => string; showAllHref: string | null; limit: number;
  action?: React.ReactNode; top?: React.ReactNode;
}) {
  const shown = filter ? rows.filter((r) => r.kind === filter) : rows;
  const visible = showAllHref ? shown.slice(0, limit) : shown;
  const chip = (on: boolean) => `flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
  const kinds = WORK_KINDS.filter((k) => rows.some((r) => r.kind === k.kind));
  return (
    <Card id="work" title="Work overview" flush action={action}>
      {top && <div className="px-6 pb-4">{top}</div>}
      {kinds.length > 1 && (
        <div className="flex flex-wrap gap-2 px-6 pb-4">
          <Link href={filterHref(null)} scroll={false} className={chip(!filter)}>All<span className={filter ? "text-slate-400" : "text-white/70"}>{rows.length}</span></Link>
          {kinds.map((k) => { const on = filter === k.kind;
            return <Link key={k.kind} href={filterHref(on ? null : k.kind)} scroll={false} className={chip(on)}>
              <span className={on ? "text-white" : k.tint}><ListIcon icon={k.icon} className="h-5 w-5" /></span>{k.label}
              <span className={on ? "text-white/70" : "text-slate-400"}>{rows.filter((r) => r.kind === k.kind).length}</span></Link>; })}
        </div>
      )}
      {shown.length ? (
        <table className="w-full table-fixed text-left text-[15px]">
          <thead className="border-y border-slate-200 text-sm font-semibold text-slate-900">
            <tr><th className="w-[33%] px-6 py-3">Item</th><th className="w-[19%] px-3 py-3">Date</th><th className="w-[22%] px-3 py-3">Status</th><th className={`py-3 text-right ${rows.some((x) => x.action) ? "pl-3 pr-[3.75rem]" : "px-6"}`}>Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visible.map((r) => { const k = WORK_KINDS.find((x) => x.kind === r.kind)!;
              return (
                <tr key={`${r.kind}-${r.id}`} className={r.href ? "hover:bg-slate-50" : ""}>
                  <td className="px-6 py-3.5 align-middle">
                    <div className="flex items-center gap-3">
                      <span className={`shrink-0 ${k.tint}`}><ListIcon icon={k.icon} /></span>
                      <div className="min-w-0">
                        {r.href ? <Link href={r.href} prefetch={false} className="block truncate font-semibold text-slate-900 hover:underline">{r.title}</Link> : <p className="truncate font-semibold text-slate-900">{r.title}</p>}
                        {r.sub && <p className="truncate text-slate-500">{r.sub}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 align-middle"><p className="text-slate-500">{r.dateLabel}</p><p className="text-slate-900">{r.date ?? "—"}</p></td>
                  <td className="px-3 py-3.5 align-middle"><StatusPill status={r.status} />{r.flag && <p className="mt-1 text-xs font-medium text-amber-700">{r.flag}</p>}</td>
                  <td className={`py-3.5 text-right align-middle tabular-nums ${rows.some((x) => x.action) ? "pl-3 pr-2" : "px-6"}`}>
                    <div className="flex items-center justify-end gap-1">
                      <div>{r.amount.map((a, i) => <p key={i} className={`whitespace-nowrap ${i ? "text-slate-500" : "text-slate-900"}`}>{a}</p>)}</div>
                      {rows.some((x) => x.action) && <div className="w-11 shrink-0">{r.action}</div>}
                    </div></td>
                </tr>);
            })}
          </tbody>
        </table>
      ) : <p className="border-t border-slate-200 px-6 py-6 text-center text-sm text-slate-500">Nothing here yet.</p>}
      {showAllHref && shown.length > limit && (
        <Link href={showAllHref} scroll={false} className="block border-t border-slate-200 px-6 py-3 text-sm font-medium text-violet-700 hover:bg-slate-50">Show all {shown.length}</Link>
      )}
    </Card>
  );
}

export function BillingCard({ rows, action }: { rows: { id: string; item: string; appliedTo: string; href?: string; date: string | null; amount: string }[]; action?: React.ReactNode }) {
  return (
    <Card id="billing" title="Billing" count={rows.length} flush action={action}>
      {rows.length ? (
        <table className="w-full table-fixed text-left text-[15px]">
          <thead className="border-y border-slate-200 text-sm font-semibold text-slate-900">
            <tr><th className="w-[33%] px-6 py-3">Item</th><th className="w-[19%] px-3 py-3">Applied to</th><th className="w-[22%] px-3 py-3">Date</th><th className="px-6 py-3 text-right">Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">{rows.map((r) => (
            <tr key={r.id} className={r.href ? "hover:bg-slate-50" : ""}>
              <td className="truncate px-6 py-3.5 font-semibold text-slate-900">{r.item}</td>
              <td className="truncate px-3 py-3.5">{r.href ? <Link href={r.href} className="text-slate-900 hover:underline">{r.appliedTo}</Link> : r.appliedTo}</td>
              <td className="px-3 py-3.5 text-slate-900">{r.date ?? "—"}</td>
              <td className="px-6 py-3.5 text-right tabular-nums text-slate-900">{r.amount}</td>
            </tr>))}
          </tbody>
        </table>
      ) : <p className="border-t border-slate-200 px-6 py-6 text-center text-sm text-slate-500">No payments recorded yet.</p>}
    </Card>
  );
}

/* ───────── Sidebar ───────── */

const SideCard = ({ id, title, action, children }: { id?: string; title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) => (
  <section id={id} className={`${card} scroll-mt-20 p-5`}>
    <div className="flex items-start justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">{title}</h2>{action}</div>
    <div className="mt-3">{children}</div>
  </section>
);

export function MoneyCard({ lifetime, balance, owing }: { lifetime: string; balance: string; owing: boolean }) {
  return (
    <SideCard title="Overview">
      <p className="text-3xl font-bold tabular-nums text-slate-900">{lifetime}</p>
      <p className="text-sm text-slate-500">Lifetime value</p>
      <p className={`mt-4 text-3xl font-bold tabular-nums ${owing ? "text-amber-700" : "text-slate-900"}`}>{balance}</p>
      <p className="text-sm text-slate-500">Current balance</p>
    </SideCard>
  );
}

export function TagsCard({ leadSource, tags, extra }: { leadSource?: string | null; tags: string[]; extra?: React.ReactNode }) {
  return (
    <SideCard title="Tags">
      {leadSource || tags.length || extra ? (
        <div className="flex flex-wrap gap-2 text-sm">
          {extra}
          {leadSource && <span className="rounded-full bg-violet-100 px-3 py-1 font-medium text-violet-800">{leadSource}</span>}
          {tags.map((t) => <span key={t} className="rounded-full bg-sky-100 px-3 py-1 text-sky-800">{t}</span>)}
        </div>
      ) : <p className="text-sm text-slate-500">No tags.</p>}
    </SideCard>
  );
}

export function LastCommunicationCard({ when, what, body, href }: { when: string | null; what: string | null; body: string | null; href?: string | null }) {
  const title = <>Last communication</>;
  const action = href && <Link href={href} scroll={false} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Open"><Svg>{D_ICON.chevron}</Svg></Link>;
  return (
    <SideCard title={title} action={action}>
      {when ? (<>
        <p className="-mt-2 text-sm text-slate-500">{when}{what && ` · ${what}`}</p>
        {body && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[15px] text-slate-800">{body}</p>}
        {href && <Link href={href} scroll={false} className="mt-1 inline-block text-sm font-medium text-violet-700">Read more…</Link>}
      </>) : <p className="text-sm text-slate-500">No texts or emails with this customer yet.</p>}
    </SideCard>
  );
}

const initials = (n?: string | null) => (n ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export function NotesCard({ notes, total, allHref, add }: {
  notes: { id: string; body: string; author: string | null; when: string }[]; total: number; allHref: string; add?: React.ReactNode;
}) {
  return (
    <section id="notes" className={`${card} scroll-mt-20 p-5`}>
      {add ? (
        <details className="group">
          <summary className={`${summary} flex items-center justify-between`}>
            <h2 className="text-lg font-bold text-slate-900">Notes</h2>
            <span className={iconBtn} aria-label="Add a note"><Svg>{D_ICON.plus}</Svg></span>
          </summary>
          <div className="mt-3">{add}</div>
        </details>
      ) : <h2 className="text-lg font-bold text-slate-900">Notes</h2>}
      {notes.length ? (
        <ul className="mt-3 space-y-4">{notes.map((n) => (
          <li key={n.id} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{initials(n.author)}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{n.author ?? "System"}</p>
              <p className="text-xs text-slate-500">{n.when}</p>
              <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm text-slate-800">{n.body}</p>
            </div>
          </li>))}
        </ul>
      ) : <p className="mt-3 text-sm text-slate-500">No notes yet.</p>}
      {total > notes.length && <Link href={allHref} scroll={false} className="mt-4 block text-sm font-medium text-violet-700">See all {total} notes</Link>}
    </section>
  );
}
