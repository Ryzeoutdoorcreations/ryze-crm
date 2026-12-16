import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { date, phone } from "@/lib/format";
import { canMergeCustomers, canMergeWithWork, duplicatesOf, mergeBlock, mergeSide, searchMergeCandidates, suggestKeep, whyText, type MergeSide } from "@/lib/customer-merge";
import { mergeCustomersAction, notDuplicateAction } from "./actions";

/**
 * Merge duplicate customers / leads (Ron + David, 2026-12-12). Its own page, not a pop-up, so both records fit side by side
 * on an iPad and stacked on a phone. /merge?a=<id> picks the other one (suggested duplicates + search); /merge?a=&b= compares
 * them, the person taps which to keep, and Merge asks once more in a .confirm-pop sheet. Rules: src/lib/customer-merge.ts.
 */
export default async function MergePage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string; q?: string; back?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canMergeCustomers(session)) redirect("/?denied=customers");
  const sp = await searchParams;
  const back = sp.back?.startsWith("/") && !sp.back.startsWith("//") ? sp.back : "";
  const seeCustomers = can(session.perms, "customers");
  const a = sp.a ? await mergeSide(sp.a) : null;
  if (!a) notFound();
  // A record that was already merged: follow it to the one it went into.
  if (a.c.mergedIntoId) redirect(`/merge?a=${a.c.mergedIntoId}${sp.b ? `&b=${sp.b}` : ""}${back ? `&back=${encodeURIComponent(back)}` : ""}`);
  const b = sp.b && sp.b !== sp.a ? await mergeSide(sp.b) : null;
  const backHref = back || (seeCustomers ? `/customers/${a.c.id}` : "/new-leads");
  const keepParam = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ a: a.c.id, ...extra });
    if (back) q.set("back", back);
    return `/merge?${q}`;
  };

  if (!b) {
    const [dups, found] = await Promise.all([duplicatesOf(a.c.id), sp.q ? searchMergeCandidates(sp.q, a.c.id) : Promise.resolve([])]);
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <div>
          <Link href={backHref} className="text-sm text-violet-700 hover:underline">← Back</Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Merge {a.c.displayName} with…</h1>
          <p className="text-sm text-slate-600">Pick the duplicate. You&apos;ll see both side by side and choose which one to keep before anything changes.</p>
        </div>
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Possible duplicates</h2>
          {dups.length ? (
            <ul className="divide-y divide-slate-100">
              {dups.map((d) => (
                <li key={d.id}>
                  <Link href={keepParam({ b: d.id })} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{d.displayName}{d.archived ? <span className="ml-1.5 text-xs font-normal text-slate-500">archived</span> : null}</span>
                      <span className="block truncate text-xs text-slate-500">{[phone(d.phone), d.email, d.city].filter(Boolean).join(" · ") || "No contact info"}</span>
                      <span className="mt-0.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">{whyText(d.why)}</span>
                    </span>
                    <span className="shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">Compare</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No one else has the same phone, email or name. Search below.</p>}
        </section>
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Find someone else</h2>
          <form method="get" className="flex gap-2">
            <input type="hidden" name="a" value={a.c.id} />
            {back && <input type="hidden" name="back" value={back} />}
            <input name="q" defaultValue={sp.q ?? ""} placeholder="Name, phone or email" autoComplete="off" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-base" />
            <button className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white">Search</button>
          </form>
          {sp.q && (found.length ? (
            <ul className="divide-y divide-slate-100">
              {found.map((d) => (
                <li key={d.id}>
                  <Link href={keepParam({ b: d.id })} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{d.displayName}{d.archived ? <span className="ml-1.5 text-xs font-normal text-slate-500">archived</span> : null}</span>
                      <span className="block truncate text-xs text-slate-500">{[phone(d.phone), d.email, d.billingCity].filter(Boolean).join(" · ") || "No contact info"}</span>
                    </span>
                    <span className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800">Compare</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">Nobody found for “{sp.q}”.</p>)}
        </section>
      </div>
    );
  }

  const mayWork = canMergeWithWork(session);
  const keepDefault = suggestKeep(a, b);
  const block = mergeBlock(a, b, mayWork);
  const card = (s: MergeSide) => {
    const c = s.c;
    const rows: [string, React.ReactNode][] = [
      ["Phone", c.phone ? phone(c.phone) : null],
      [c.phone2Label ? `2nd phone (${c.phone2Label})` : "2nd phone", c.phone2 ? phone(c.phone2) : null],
      ["Email", c.email],
      ["Address", [c.billingStreet1, c.billingCity, c.billingZip].filter(Boolean).join(", ") || null],
      ["Lead source", c.leadSource?.name ?? null],
      ["Sales rep", c.assignedTo?.name ?? null],
      ["Lead / deal", s.openDeal ? s.openDeal.stage.name : c.opportunities[0] ? `${c.opportunities[0].stage.name} (closed)` : null],
      ["Added", date(c.createdAt)],
    ];
    return (
      <label key={c.id} className="block cursor-pointer rounded-2xl border-2 border-slate-200 bg-white p-4 has-[:checked]:border-violet-600 has-[:checked]:ring-2 has-[:checked]:ring-violet-200">
        <div className="flex items-start gap-3">
          <input type="radio" name="keep" value={c.id} defaultChecked={c.id === keepDefault.c.id} required className="mt-1 h-5 w-5 shrink-0 accent-violet-700" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Keep this one</p>
            <p className="truncate text-lg font-semibold text-slate-900">{c.displayName}</p>
            {(c.archived || c.jobberId) && <p className="text-xs text-slate-500">{[c.archived && "Archived", c.jobberId && "From Jobber"].filter(Boolean).join(" · ")}</p>}
          </div>
        </div>
        <dl className="mt-3 space-y-1.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="w-24 shrink-0 text-slate-500">{k}</dt>
              <dd className={`min-w-0 flex-1 break-words ${v ? "text-slate-900" : "text-slate-400"}`}>{v || "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-slate-600"><span className="font-medium text-slate-800">On file:</span> {s.has.length ? s.has.join(", ") : "nothing else yet"}</p>
        {c.tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{c.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{t}</span>)}</p>}
        {seeCustomers && <Link href={`/customers/${c.id}`} className="mt-2 inline-block text-sm text-violet-700 hover:underline">Open customer page</Link>}
      </label>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <Link href={keepParam({})} className="text-sm text-violet-700 hover:underline">← Pick someone else</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Merge duplicates</h1>
        <p className="text-sm text-slate-600">Tap the one to keep. Everything on the other one moves onto it: notes, tries, appointments, quotes, texts, photos, tags and the rest. Blank details on the one you keep (email, address, a 2nd phone) are filled in from the other.</p>
      </div>
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <form action={mergeCustomersAction} className="space-y-4">
        <input type="hidden" name="a" value={a.c.id} />
        <input type="hidden" name="b" value={b.c.id} />
        {back && <input type="hidden" name="back" value={back} />}
        <div className="grid gap-3 md:grid-cols-2">{card(a)}{card(b)}</div>
        {a.openDeal && b.openDeal && <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">Both are open leads. They become one lead card: the one furthest along stays, and the other&apos;s tries, notes and appointments move onto it.</p>}
        {block ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"><b>Can&apos;t merge these.</b> {block}</p>
        ) : (
          <details className="confirm-pop">
            <summary className="block w-full cursor-pointer rounded-xl bg-violet-700 px-5 py-3 text-center text-base font-semibold text-white sm:w-auto sm:inline-block">Merge…</summary>
            <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-label="Merge these customers">
              <p className="text-base font-semibold text-slate-900">Merge {a.c.displayName} and {b.c.displayName}?</p>
              <p className="text-sm text-slate-600">The one you picked stays. The other one&apos;s history moves onto it and the other record is archived (it points to the one you kept). This can&apos;t be undone from the app, so check you picked the right one.</p>
              <button className="w-full rounded-xl bg-violet-700 px-5 py-3 text-sm font-semibold text-white">Yes, merge them</button>
            </div>
          </details>
        )}
      </form>
      <form action={notDuplicateAction} className="border-t border-slate-200 pt-4">
        <input type="hidden" name="a" value={a.c.id} />
        <input type="hidden" name="b" value={b.c.id} />
        {back && <input type="hidden" name="back" value={back} />}
        <p className="text-sm text-slate-600">Different people (a spouse, a shared number)?</p>
        <button className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 sm:w-auto">Not a duplicate, stop suggesting</button>
      </form>
    </div>
  );
}
