import Link from "next/link";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { can } from "@/lib/permissions";
import { navFor } from "@/lib/nav";
import { quoteOfTheDay } from "@/lib/daily-quote";
import { checkinsDueWhere } from "@/lib/no-sale";
import { AppUpdatePrompt } from "@/components/app-update-prompt";
import { homeBoard, homeWatch } from "@/lib/home-board";
import { myDay } from "@/lib/my-day";
import { HomeScoreboard } from "@/components/home-scoreboard";
import { HomeWatch } from "@/components/home-watch";
import { HomeMyDay } from "@/components/home-my-day";
import { HomeTiles } from "@/components/home-tiles";

const AZ = "America/Phoenix";

/**
 * RyzeOS home (David 2026-12-22): the scoreboard for the person's role (home-board-core.ts), their day, and a button for
 * every screen they use.
 */
export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user, perms } = session;
  const now = new Date();
  const hour = Number(now.toLocaleString("en-US", { timeZone: AZ, hour: "numeric", hour12: false }));
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = user.name.split(/\s+/)[0];

  const [quote, board, watch, day, trained, checkins] = await Promise.all([
    quoteOfTheDay(now),
    // A problem with the numbers never keeps anyone from their day and their tiles.
    homeBoard(session, "month", now).catch((e) => { console.error("home scoreboard", e); return null; }),
    homeWatch(session, now).catch((e) => { console.error("home watch", e); return null; }),
    myDay(session, now),
    db.tutorialRun.count({ where: { userId: user.id, status: { in: ["done", "active", "assigned"] } } }),
    // Sales appointments this person ran that didn't sign and still need the quick "how did it go?" check-in (David, 2026-12-05).
    can(perms, "scheduling", "edit") ? db.appointment.findMany({ where: checkinsDueWhere(user.id), orderBy: { startAt: "desc" }, take: 10,
      select: { id: true, startAt: true, customer: { select: { id: true, displayName: true } } } }) : [],
  ]);
  // Messages, Customer texts and AXIS already have buttons in the top bar, so they get no tile here.
  const IN_TOP_BAR = ["/", "/messages", "/texts", "/assistant", "/academy"];
  const tiles = navFor(session).items.filter((i) => !IN_TOP_BAR.includes(i.href));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <AppUpdatePrompt />
      <header>
        <p className="text-sm text-slate-500">{now.toLocaleDateString("en-US", { timeZone: AZ, weekday: "long", month: "long", day: "numeric" })}</p>
        <h1 className="text-3xl font-bold text-slate-900">{hello}, {first}</h1>
      </header>

      <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-violet-800">Quote of the day</p>
        <blockquote className="mt-1.5 text-xl font-semibold leading-snug text-slate-900 sm:text-2xl">&ldquo;{quote.text}&rdquo;</blockquote>
        {quote.by && <p className="mt-1.5 text-sm text-slate-600">{quote.by}</p>}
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

      {board && <HomeScoreboard first={board} />}
      {watch && <HomeWatch w={watch} />}
      <HomeMyDay items={day} now={now} />

      <HomeTiles tiles={tiles} saved={user.homeTileOrder} />
    </div>
  );
}
