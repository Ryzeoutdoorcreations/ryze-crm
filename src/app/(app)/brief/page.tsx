import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { canSeeBrief } from "@/lib/nav";
import { briefConfig, briefHeadline, buildBrief, type BriefItem } from "@/lib/daily-brief";
import { BriefSummary } from "./summary";
import { saveBriefConfigAction, sendBriefTestAction } from "./actions";

export const dynamic = "force-dynamic";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

/**
 * Daily brief (David 2026-12-11): what needs attention today, for owners and managers. The same brief goes to their phones at
 * 7 AM Arizona. Live numbers every time the page opens; Onyx's "Focus today" is written once a day. See src/lib/daily-brief.ts.
 */
export default async function BriefPage({ searchParams }: { searchParams: Promise<{ saved?: string; sent?: string; all?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeBrief(s.perms, s.user.role.ownRecordsOnly)) redirect("/");
  const sp = await searchParams;
  const all = sp.all === "1";
  const prices = can(s.perms, "quotes") || can(s.perms, "financials");
  const [b, cfg] = await Promise.all([buildBrief(), briefConfig()]);
  const kept = (await db.setting.findUnique({ where: { key: `brief.summary:${b.day}` } }))?.value as { text?: string } | undefined;
  const y = b.yesterday;
  const LIMIT = all ? 100 : 6;
  const dayWords = new Date(`${b.day}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "long", day: "numeric" });

  const list = (items: BriefItem[], href?: (x: BriefItem) => string) => (
    <ul className="divide-y divide-slate-100">
      {items.slice(0, LIMIT).map((x) => (
        <li key={x.id}><Link href={href ? href(x) : `/customers/${x.customerId}`} className="flex items-center gap-3 py-2.5">
          <span className="min-w-0 flex-1"><span className="block truncate font-medium text-slate-900">{x.name}</span>
            <span className="block truncate text-xs text-slate-500">{[x.note, x.rep].filter(Boolean).join(" · ")}</span></span>
          {prices && x.value ? <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-700">{usd(x.value)}</span> : null}
          <span aria-hidden className="text-slate-300">›</span>
        </Link></li>))}
      {items.length > LIMIT && <li className="pt-2"><Link href="/brief?all=1" className="text-sm font-medium text-violet-700">Show all {items.length} ›</Link></li>}
    </ul>
  );
  const card = (title: string, n: number, tone: "red" | "amber" | "slate", hint: string, body: React.ReactNode, link?: { href: string; label: string }) => (
    <section className={`min-w-0 overflow-hidden rounded-2xl border bg-white p-4 ${n ? (tone === "red" ? "border-red-200" : tone === "amber" ? "border-amber-200" : "border-slate-200") : "border-slate-200"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h2 className="min-w-0 font-semibold text-slate-900">{title} <span className={`ml-1 rounded-full px-2 py-0.5 text-sm ${n ? (tone === "red" ? "bg-red-100 text-red-800" : tone === "amber" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700") : "bg-emerald-50 text-emerald-700"}`}>{n || "✓"}</span></h2>
        {link && <Link href={link.href} className="shrink-0 text-sm text-violet-700">{link.label} ›</Link>}
      </div>
      <p className="break-words text-xs text-slate-500">{hint}</p>
      {n ? <div className="mt-1">{body}</div> : <p className="mt-2 text-sm text-emerald-700">All caught up.</p>}
    </section>
  );
  const stat = (label: string, v: string | number) => (
    <div className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-xl font-bold tabular-nums text-slate-900">{v}</p><p className="text-xs text-slate-500">{label}</p></div>);

  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-4">
      <header>
        <p className="text-sm text-slate-500">{dayWords}</p>
        <h1 className="text-2xl font-bold text-slate-900">🌅 Daily brief</h1>
        <p className="text-sm text-slate-600">{briefHeadline(b)}</p>
      </header>
      {sp.sent && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Sent to your phone. It also went into your 🔔.</p>}
      {sp.saved && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}

      <BriefSummary initial={kept?.text ?? null} canAsk={can(s.perms, "ai")} />

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Yesterday</h2>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {stat("New leads", y.leads)}{stat("Call/text tries", y.tries)}{stat("Booked", y.booked)}{stat("Ran", y.ran)}
          {stat("Sold", y.sold)}{prices ? stat("Sold $", usd(y.soldValue)) : stat("✨ Follow-up texts", y.onyxTexts)}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {card("Leads nobody has touched", b.untouched.length, "red", "New leads with no call or text yet. Speed to lead: call these first.",
          list(b.untouched, () => "/new-leads"), { href: "/new-leads", label: "Lead pipeline" })}
        {card("Tries yesterday", b.triesByPerson.filter((p) => p.tries === 0).length, "amber", "Every 📞 Call tap and every text sent counts. Setters and office staff with none are flagged.",
          <ul className="divide-y divide-slate-100">{b.triesByPerson.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2"><span className="font-medium text-slate-900">{p.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-sm tabular-nums ${p.tries ? "bg-slate-100 text-slate-700" : "bg-amber-100 font-semibold text-amber-900"}`}>{p.tries}</span></li>))}</ul>)}
        {card("Leads going cold", b.cold.length, "amber", "In Attempting or Follow up with no try in 2+ days.", list(b.cold), { href: "/follow-ups", label: "Follow-ups" })}
        {card("Deals at risk", b.atRisk.length, "red", `Past their stage's time limit or follow-up overdue${prices && b.atRiskValue ? `, ${usd(b.atRiskValue)} total` : ""}. Biggest first.`, list(b.atRisk), { href: "/pipeline", label: "Sales pipeline" })}
        {card("Missing no-sale check-ins", b.checkins.length, "amber", b.checkinsByRep.map((r) => `${r.rep} ${r.n}`).join(" · ") || "", list(b.checkins, (x) => `/customers/${x.customerId}#checkins`))}
        {card("Overdue follow-ups", b.overdue.length, "amber", b.overdueByRep.map((r) => `${r.rep} ${r.n}`).join(" · ") || "", list(b.overdue), { href: "/follow-ups", label: "Follow-ups" })}
        {card("Customer texts not answered", b.unanswered.length, "red", "Replies nobody has opened for 2+ hours.", list(b.unanswered, (x) => `/texts/${x.customerId}`), { href: "/texts", label: "Texts" })}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Phone alert</h2>
        <p className="text-sm text-slate-600">{cfg.on ? `Goes out every morning at ${new Date(`2026-01-01T${cfg.at}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} Arizona time.` : "Turned off."} Who gets it: Settings › Notifications › 🌅 Daily brief.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          {can(s.perms, "settings", "edit") && (
            <form action={saveBriefConfigAction} className="flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="on" defaultChecked={cfg.on} className="h-5 w-5" /> Send it</label>
              <label className="text-sm">Time <input type="time" name="at" defaultValue={cfg.at} className="ml-1 rounded-md border border-slate-300 px-2 py-1.5" /></label>
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Save</button>
            </form>)}
          <form action={sendBriefTestAction}><button className="rounded-lg border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-800">📲 Send me a test</button></form>
        </div>
      </section>
    </div>
  );
}
