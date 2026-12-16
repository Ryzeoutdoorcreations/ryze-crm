import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { canSendTexts } from "@/lib/customer-texts";
import { followUpQueue, type QueueRow } from "@/lib/follow-up-queue";
import { canSeeFollowUps } from "@/lib/nav";
import { CallButton } from "@/components/call-button";

export const dynamic = "force-dynamic";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

/**
 * Follow-ups (David 2026-12-11): everyone who didn't close on the first visit, in one list, with ✨ Text (Onyx drafts a
 * personal follow-up from the notes, check-in and quote; the person reads it and taps Send) and 📞 Call. See src/lib/follow-up-queue.ts.
 */
export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeFollowUps(s.perms)) redirect("/");
  const own = s.user.role.ownRecordsOnly;
  const { who } = await searchParams;
  const mine = own || who === "mine";
  const q = await followUpQueue(s, { mine });
  const texting = canSendTexts(s.perms);
  const onyx = texting && can(s.perms, "ai");
  const total = q.due.length + q.leads.length + q.deals.length + q.revive.length;

  const row = (r: QueueRow) => (
    <li key={r.key} className={`min-w-0 rounded-xl border bg-white p-3 ${r.late ? "border-amber-300" : "border-slate-200"}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link href={`/customers/${r.customerId}`} className="block truncate font-semibold text-slate-900 hover:text-violet-700">{r.name}</Link>
          <p className={`text-sm ${r.late ? "font-medium text-amber-800" : "text-slate-600"}`}>{r.why}</p>
          {r.detail && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{r.detail}</p>}
          {(r.city || (r.rep && !mine)) && <p className="mt-0.5 truncate text-xs text-slate-400">{[r.city, !mine && r.rep ? `Rep: ${r.rep}` : null].filter(Boolean).join(" · ")}</p>}
        </div>
        {r.value != null && <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-700">{usd(r.value)}</span>}
      </div>
      {r.phone && (
        <div className="mt-2 flex gap-2">
          {onyx
            ? <Link href={`/texts/${r.customerId}?draft=1`} className="flex-1 rounded-lg bg-violet-700 px-3 py-2.5 text-center text-sm font-semibold text-white">✨ Text</Link>
            : texting && <Link href={`/texts/${r.customerId}`} className="flex-1 rounded-lg bg-violet-700 px-3 py-2.5 text-center text-sm font-semibold text-white">💬 Text</Link>}
          <CallButton phone={r.phone} customerId={r.customerId} className="flex-1 rounded-lg bg-violet-50 px-3 py-2.5 text-center text-sm font-semibold text-violet-800">📞 Call</CallButton>
        </div>
      )}
    </li>
  );
  const section = (title: string, hint: string, rows: QueueRow[], empty: string) => (
    <section className="space-y-2">
      <div><h2 className="text-lg font-semibold text-slate-900">{title} <span className="font-normal text-slate-400">{rows.length}</span></h2>
        <p className="text-sm text-slate-500">{hint}</p></div>
      {rows.length ? <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">{rows.map(row)}</ul> : <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">{empty}</p>}
    </section>
  );
  const chip = (on: boolean) => `rounded-md px-3 py-1 ${on ? "bg-slate-900 text-white" : "text-slate-700"}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">Follow-ups <span className="text-lg font-normal text-slate-400">{total}</span></h1>
          {!own && (
            <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
              <Link href="/follow-ups" className={chip(!mine)}>Everyone</Link>
              <Link href="/follow-ups?who=mine" className={chip(mine)}>Only mine</Link>
            </div>)}
        </div>
        <p className="text-sm text-slate-600">Everyone who didn&apos;t close on the first visit and needs a nudge.{onyx ? " Tap ✨ Text and Onyx writes a personal text from their notes, check-in and quote. Read it, change anything, then tap Send." : ""}</p>
      </header>
      {section("Due today", "Follow-ups you scheduled, and ones from no-sale check-ins.", q.due, "Nothing due today.")}
      {q.seesLeads && section("Leads to follow up", "Talked to them, call back later (Lead pipeline › Follow up). Longest waiting first.", q.leads, "No leads waiting on a follow-up.")}
      {q.seesDeals && section("Deals to rehash", "Ran, quoted, Follow-Up and Rehash deals. Most likely to close first, then the ones nobody has touched the longest.", q.deals, "No deals waiting on the customer.")}
      {q.seesQuotes && section("Old quotes to revive", "Quotes sent 3 weeks to a year ago that never closed (Jobber history too). Biggest first.", q.revive, "No old quotes to revive.")}
    </div>
  );
}
