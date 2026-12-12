import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { listResponses, ownerDisplay } from "@/lib/mailers";
import { canEditMailers, canSeeMailers } from "../access";
import { deleteListAction, keepTopAction, markMailedAction } from "../actions";
import { RowToggle } from "./row-toggle";

export const dynamic = "force-dynamic";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const SHOW = 300;
type View = "mail" | "off" | "customers" | "builders";

export default async function MailerListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; new?: string; saved?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeMailers(s)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const view: View = (["mail", "off", "customers", "builders"] as const).find((v) => v === sp.view) ?? "mail";
  const list = await db.mailerList.findUnique({ where: { id } });
  if (!list) notFound();
  const edit = canEditMailers(s);

  const where = view === "mail" ? { excluded: false } : view === "off" ? { excluded: true, customerId: null, builderOwned: false }
    : view === "customers" ? { customerId: { not: null } } : { builderOwned: true };
  const [counts, homes, avg, responses, otherLists] = await Promise.all([
    Promise.all([
      db.mailerHome.count({ where: { listId: id } }),
      db.mailerHome.count({ where: { listId: id, excluded: false } }),
      db.mailerHome.count({ where: { listId: id, excluded: true, customerId: null, builderOwned: false } }),
      db.mailerHome.count({ where: { listId: id, customerId: { not: null } } }),
      db.mailerHome.count({ where: { listId: id, builderOwned: true } }),
    ]),
    db.mailerHome.findMany({ where: { listId: id, ...where }, orderBy: [{ score: "desc" }, { id: "asc" }], take: SHOW }),
    db.mailerHome.aggregate({ where: { listId: id, excluded: false }, _avg: { homeValue: true, lotSqft: true, score: true } }),
    listResponses(id),
    db.mailerHome.findMany({ where: { listId: { not: id }, excluded: false, list: { mailedAt: { not: null } },
      addressKey: { in: (await db.mailerHome.findMany({ where: { listId: id, excluded: false }, select: { addressKey: true } })).map((h) => h.addressKey) } },
      select: { addressKey: true }, distinct: ["addressKey"] }),
  ]);
  const [total, toMail, leftOff, customers, builders] = counts;
  const cost = list.pieces && list.costPerPiece ? list.pieces * list.costPerPiece : null;
  const won = responses.filter((r) => r.won);
  const sold = won.reduce((a, r) => a + r.amount, 0);
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Phoenix" });
  const isoDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const tab = (v: View, label: string, n: number) => (
    <Link href={`/mailers/${id}${v === "mail" ? "" : `?view=${v}`}`} className={`shrink-0 rounded-md px-3 py-2 text-sm ${view === v ? "bg-slate-900 text-white" : "text-slate-700"}`}>
      {label} <span className={view === v ? "text-slate-300" : "text-slate-400"}>{n.toLocaleString()}</span></Link>);
  const input = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base";
  const f = (list.filters ?? {}) as { matched?: number; looked?: number; skipped?: number };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-1">
        <Link href="/mailers" className="text-sm text-violet-700">‹ Mailers</Link>
        <h1 className="text-2xl font-bold text-slate-900">{list.name}</h1>
        <p className="text-sm text-slate-600">Offer code <b>{list.code}</b> · {list.source === "maricopa" ? "Maricopa County Assessor" : "CSV upload"} · made {day(list.createdAt)}
          {list.mailedAt ? ` · mailed ${day(list.mailedAt)}` : ""}</p>
        {sp.new && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">List saved: {total.toLocaleString()} homes
          {f.matched && f.matched > (f.looked ?? 0) ? ` (the ${f.looked?.toLocaleString()} most recent move-ins of ${f.matched.toLocaleString()} matches)` : ""}
          {f.skipped ? `, ${f.skipped} rows skipped with no address` : ""}. Current customers and builder-owned homes are already left off.</p>}
        {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Saved.</p>}
      </header>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["To mail", toMail.toLocaleString()], ["Avg home value", avg._avg.homeValue ? usd(avg._avg.homeValue) : "–"],
          ["Avg lot", avg._avg.lotSqft ? `${Math.round(avg._avg.lotSqft).toLocaleString()} sq ft` : "–"], ["Avg score", avg._avg.score ? String(Math.round(avg._avg.score)) : "–"]]
          .map(([k, v]) => <div key={k} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-semibold text-slate-900">{v}</p></div>)}
      </section>

      <section className="flex flex-col gap-2 sm:flex-row">
        <a href={`/api/mailers/${id}`} className="flex h-12 flex-1 items-center justify-center rounded-lg bg-violet-700 text-base font-semibold text-white">⬇ Download print file ({toMail.toLocaleString()})</a>
        {edit && (
          <form action={keepTopAction.bind(null, id)} className="flex flex-1 gap-2">
            <input name="top" inputMode="numeric" defaultValue={Math.min(500, toMail || 500)} aria-label="How many to keep" className="h-12 w-28 rounded-lg border border-slate-300 px-3 text-base" />
            <button className="h-12 flex-1 rounded-lg border border-violet-300 text-base font-semibold text-violet-800">Keep the top ones</button>
          </form>)}
      </section>
      {otherLists.length > 0 && <p className="text-sm text-amber-800">{otherLists.length.toLocaleString()} of these homes were already on a list you mailed.</p>}
      <p className="text-xs text-slate-500">The print file has name (&ldquo;owner or Current Resident&rdquo;), address, city, state, zip and the offer code, best score first. It uploads as is to Lob, PostGrid or a local printer.</p>

      {(list.mailedAt || edit) && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-semibold text-slate-900">Results</h2>
          {list.mailedAt ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[["Called in", String(responses.length)], ["Sold", String(won.length)], ["Sold $", sold ? usd(sold) : "–"],
                  ["Cost per lead", cost && responses.length ? usd(cost / responses.length) : cost ? `${usd(cost)} spent` : "–"]]
                  .map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-semibold text-slate-900">{v}</p></div>)}
              </div>
              {responses.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {responses.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <Link href={`/customers/${r.id}`} className="min-w-0 truncate font-medium text-violet-700">{r.name}</Link>
                      <span className="shrink-0 text-slate-500">{r.won ? `Sold ${usd(r.amount)}` : day(r.createdAt)}{r.byCode ? " · code" : ""}</span>
                    </li>))}
                </ul>
              ) : <p className="text-sm text-slate-500">Nobody yet. New customers at an address on this list (or with {list.code} in their notes) show up here.</p>}
            </>
          ) : <p className="text-sm text-slate-500">Once it&apos;s mailed, put the date in below. New customers at an address on this list, or with {list.code} in their notes, then show up here with cost per lead.</p>}
          {edit && (
            <form action={markMailedAction.bind(null, id)} className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-medium text-slate-700">Mailed on<input type="date" name="mailedAt" defaultValue={list.mailedAt ? isoDay(list.mailedAt) : ""} className={input} /></label>
              <label className="text-sm font-medium text-slate-700">Pieces<input name="pieces" inputMode="numeric" defaultValue={list.pieces ?? (toMail || "")} className={input} /></label>
              <label className="text-sm font-medium text-slate-700">Cost per piece<input name="cost" inputMode="decimal" defaultValue={list.costPerPiece ?? ""} placeholder="$0.65" className={input} /></label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-3">Notes (offer, design, printer)<input name="notes" defaultValue={list.notes ?? ""} className={input} /></label>
              <button className="h-12 rounded-lg bg-slate-900 text-base font-semibold text-white sm:col-span-3">Save</button>
            </form>)}
        </section>)}

      <section className="space-y-2">
        <div className="-mx-1 flex gap-1 overflow-x-auto rounded-lg border border-slate-300 bg-white p-0.5">
          {tab("mail", "To mail", toMail)}{tab("off", "Left off", leftOff)}{tab("customers", "Customers", customers)}{tab("builders", "Builder owned", builders)}
        </div>
        {homes.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {homes.map((h) => (
              <li key={h.id} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${h.score >= 70 ? "bg-emerald-100 text-emerald-800" : h.score >= 45 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{h.score}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{h.street}</p>
                  <p className="truncate text-sm text-slate-600">{[h.city, h.zip].filter(Boolean).join(" ")}{h.ownerName ? ` · ${ownerDisplay(h.ownerName)}` : ""}</p>
                  <p className="text-xs text-slate-500">{[h.yearBuilt ? `Built ${h.yearBuilt}` : null, h.homeValue ? usd(h.homeValue) : null, h.lotSqft ? `${h.lotSqft.toLocaleString()} sq ft lot` : null,
                    h.boughtAt ? `moved in ${day(h.boughtAt)}` : null, h.ownerOccupied === false ? "rental" : null].filter(Boolean).join(" · ")}</p>
                  {h.customerId && <Link href={`/customers/${h.customerId}`} className="text-xs font-medium text-violet-700">Already a customer ›</Link>}
                </div>
                {edit && <RowToggle id={h.id} excluded={h.excluded} />}
              </li>))}
          </ul>
        ) : <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">None here.</p>}
        {homes.length === SHOW && <p className="text-center text-xs text-slate-500">Showing the top {SHOW}. The print file has all of them.</p>}
      </section>

      {can(s.perms, "marketing", "delete") && (
        <details className="confirm-pop">
          <summary className="cursor-pointer text-sm text-red-700">Delete this list</summary>
          <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-label="Delete list">
            <h3 className="text-lg font-semibold text-slate-900">Delete &ldquo;{list.name}&rdquo;?</h3>
            <p className="text-sm text-slate-600">The homes and results on it go too. Customers stay.</p>
            <form action={deleteListAction.bind(null, id)}><button className="h-12 w-full rounded-lg bg-red-600 text-base font-semibold text-white">Delete list</button></form>
          </div>
        </details>)}
    </div>
  );
}
