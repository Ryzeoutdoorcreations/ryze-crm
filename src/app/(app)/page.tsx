import Link from "next/link";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";
import { navFor } from "@/lib/nav";
import { myAppointments } from "@/lib/scope";
import { quoteOfTheDay } from "@/lib/daily-quote";
import { azMidnight, addDays } from "@/lib/day-map";
import { checkinsDueWhere } from "@/lib/no-sale";
import { AppUpdatePrompt } from "@/components/app-update-prompt";
import { canStartNow } from "@/lib/appointment-start";

const AZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: AZ, hour: "numeric", minute: "2-digit" });

/** RyzeOS home: a greeting, the quote of the day, what's on today for this person, and big buttons to every screen they use. */
export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user, perms } = session;
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: AZ });
  const dayStart = azMidnight(today), dayEnd = azMidnight(addDays(today, 1));
  const hour = Number(now.toLocaleString("en-US", { timeZone: AZ, hour: "numeric", hour12: false }));
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = user.name.split(/\s+/)[0];

  const [quote, appts, tasks, trained, checkins] = await Promise.all([
    quoteOfTheDay(now),
    can(perms, "scheduling") ? db.appointment.findMany({ where: { ...myAppointments(user.id), startAt: { gte: dayStart, lt: dayEnd }, status: { not: "cancelled" } },
      orderBy: { startAt: "asc" }, include: { assignedTo: { select: { name: true } }, customer: { select: { id: true, displayName: true, billingStreet1: true, billingCity: true, isTest: true } } } }) : [],
    db.task.findMany({ where: { completedAt: null, dueAt: { lt: dayEnd }, assignees: { some: { userId: user.id } } }, orderBy: { dueAt: "asc" }, take: 8,
      include: { customer: { select: { id: true, displayName: true } } } }),
    db.tutorialRun.count({ where: { userId: user.id, status: { in: ["done", "active", "assigned"] } } }),
    // Sales appointments this person ran that didn't sign and still need the quick "how did it go?" check-in (David, 2026-12-05).
    can(perms, "scheduling", "edit") ? db.appointment.findMany({ where: checkinsDueWhere(user.id), orderBy: { startAt: "desc" }, take: 10,
      select: { id: true, startAt: true, customer: { select: { id: true, displayName: true } } } }) : [],
  ]);
  // Messages, Customer texts and AXIS already have buttons in the top bar, so they get no tile here.
  const IN_TOP_BAR = ["/", "/messages", "/texts", "/assistant", "/academy"];
  const tiles = navFor(session).items.filter((i) => !IN_TOP_BAR.includes(i.href));
  // The last tile stretches to fill its row, so the grid never ends with one lonely tile (2 columns on a phone, 3 on an iPad, 4 on desktop).
  const PHONE = ["", "col-span-2"], IPAD = ["sm:col-span-1", "sm:col-span-3", "sm:col-span-2"], DESK = ["lg:col-span-1", "lg:col-span-4", "lg:col-span-3", "lg:col-span-2"];
  const lastSpan = [PHONE[tiles.length % 2], IPAD[tiles.length % 3], DESK[tiles.length % 4]].join(" ");

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <AppUpdatePrompt />
      <header>
        <p className="text-sm text-slate-500">{now.toLocaleDateString("en-US", { timeZone: AZ, weekday: "long", month: "long", day: "numeric" })}</p>
        <h1 className="text-3xl font-bold text-slate-900">{hello}, {first}</h1>
      </header>

      <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)] p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-white/70">Quote of the day</p>
        <blockquote className="mt-3 text-2xl font-semibold leading-snug sm:text-3xl">&ldquo;{quote.text}&rdquo;</blockquote>
        {quote.by && <p className="mt-3 text-white/80">— {quote.by}</p>}
      </section>

      {!trained && (
        <Link href="/academy" className="flex items-center gap-4 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-violet-950">
          <span aria-hidden className="text-3xl">🎓</span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">Take your RyzeOS training</span>
            <span className="block text-sm text-violet-900/80">A few minutes, one tap at a time, on the real screens.</span></span>
          <span aria-hidden className="text-xl">›</span>
        </Link>
      )}

      {checkins.length > 0 && (
        <section data-tour="checkins-due" className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
          <h2 className="font-semibold text-slate-900">Finish your appointment check-ins</h2>
          <p className="text-sm text-slate-600">Sold or no sale? Takes 20 seconds each.</p>
          <ul className="mt-2 divide-y divide-amber-200">{checkins.map((a) => (
            <li key={a.id}><Link href={`/customers/${a.customer.id}#checkins`} className="flex items-center gap-3 py-3">
              <span className="w-20 shrink-0 text-sm text-slate-500">{a.startAt.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{a.customer.displayName}</span>
              <span aria-hidden className="text-amber-700">›</span>
            </Link></li>))}</ul>
        </section>
      )}

      {(appts.length > 0 || tasks.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {appts.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold text-slate-900">Your appointments today</h2>
              <ul className="mt-2 divide-y divide-slate-100">{appts.map((a) => (
                <li key={a.id} className="flex items-center gap-2"><Link href={`/customers/${a.customer.id}?appt=${a.id}`} data-tour={a.customer.isTest ? "practice-appt" : undefined} className="flex min-w-0 flex-1 items-center gap-3 py-3">
                  <span className="w-20 shrink-0 font-semibold tabular-nums text-violet-700">{time(a.startAt)}</span>
                  <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{a.customer.displayName}{a.customer.isTest && <span className="ml-1.5 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">🎓 Practice</span>}</span>
                    {a.assignedToId !== user.id && <span className="block truncate text-xs font-medium text-indigo-700">Shadowing {a.assignedTo?.name ?? "(no rep yet)"}</span>}
                    <span className="block truncate text-sm text-slate-500">{[a.customer.billingStreet1, a.customer.billingCity].filter(Boolean).join(", ")}</span></span>
                </Link>
                {/* Quick Start for the rep's own appointment (David 2026-12-20: tap it when you pull up). */}
                {a.assignedToId === user.id && (a.startedAt
                  ? <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">▶ {time(a.startedAt)}</span>
                  : canStartNow(a) && <Link href={`/start/${a.id}?from=home`} className="shrink-0 rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white shadow-sm active:bg-green-800">▶ Start</Link>)}
                </li>))}</ul>
            </section>)}
          {tasks.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold text-slate-900">Your to-dos</h2>
              <ul className="mt-2 divide-y divide-slate-100">{tasks.map((t) => (
                <li key={t.id}><Link href={t.customer ? `/customers/${t.customer.id}` : `/schedule/item/task/${t.id}`} className="flex items-center gap-3 py-3">
                  <span className={`w-20 shrink-0 text-sm ${t.dueAt < dayStart ? "font-semibold text-red-600" : "text-slate-500"}`}>{t.dueAt < dayStart ? "Overdue" : t.hasTime ? time(t.dueAt) : "Today"}</span>
                  <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{t.title}</span>
                    {t.customer && <span className="block truncate text-sm text-slate-500">{t.customer.displayName}</span>}</span>
                </Link></li>))}</ul>
            </section>)}
        </div>
      )}

      <section>
        <h2 className="mb-2 font-semibold text-slate-900">Go to</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tiles.map((t, i) => (
            <Link key={t.href} href={t.href} className={`${i === tiles.length - 1 ? lastSpan : ""} flex min-h-24 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition active:scale-[0.98] hover:border-violet-300 hover:shadow-sm`}>
              <span aria-hidden className="text-2xl">{t.icon}</span>
              <span className="font-medium text-slate-900">{t.label}</span>
            </Link>))}
        </div>
      </section>
    </div>
  );
}
