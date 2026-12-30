import Link from "next/link";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { BUG_STATUS, BUG_STYLE, OPEN_STATUSES, canManageBugs, feedKey, githubReady, syncBugReports } from "@/lib/bug-reports";
import { getSetting } from "@/lib/settings";
import { recentServerErrors } from "@/lib/server-errors";
import { AutoFixSwitch, CopyKey, ReportBugButton } from "@/components/bugs/bug-buttons";

const card = "bg-white rounded-xl border border-slate-200 p-5 space-y-3";
const when = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" }).format(d);

/** Bug reports: everything the team reported (Owner and Admins), or your own reports (everyone else). */
export default async function BugsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const manage = canManageBugs(session.user.role.key);
  // Fresh statuses from GitHub when the list opens (at most once a minute per report; never holds the page up long).
  if (manage) await Promise.race([syncBugReports({ minAgeMs: 60_000 }).catch(() => null), new Promise((r) => setTimeout(r, 4000))]);
  const mine = manage ? {} : { userId: session.user.id };
  const sel = { id: true, number: true, note: true, status: true, statusNote: true, context: true, createdAt: true, prNumber: true, user: { select: { name: true } } } as const;
  const [open, done, autoFix, errors] = await Promise.all([
    db.bugReport.findMany({ where: { ...mine, status: { in: OPEN_STATUSES } }, orderBy: { createdAt: "desc" }, take: 100, select: sel }),
    db.bugReport.findMany({ where: { ...mine, status: { notIn: OPEN_STATUSES } }, orderBy: { updatedAt: "desc" }, take: 50, select: sel }),
    getSetting("bugs.autoFix"),
    manage ? recentServerErrors() : [],
  ]);
  const ready = githubReady();
  const row = (b: (typeof open)[number]) => (
    <li key={b.id}><Link href={`/bugs/${b.id}`} className="block space-y-1 px-1 py-3 hover:bg-slate-50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-slate-900">#{b.number}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{b.note.split("\n").find((l) => l.trim()) ?? "Bug report"}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${BUG_STYLE[b.status] ?? ""}`}>{BUG_STATUS[b.status as keyof typeof BUG_STATUS] ?? b.status}</span>
      </div>
      <p className="text-xs text-slate-500">{[b.user?.name, (b.context as { url?: string } | null)?.url, when(b.createdAt)].filter(Boolean).join(" · ")}</p>
    </Link></li>
  );
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{manage ? "Bug reports" : "My bug reports"}</h1>
        <ReportBugButton />
      </div>
      <p className="text-sm text-slate-600">Anyone can tap <b>More → 🐞 Report a bug</b> on any screen. It sends a screenshot, a note and what the phone was doing.
        {manage && " Claude looks for the cause and makes a fix. Fixes go live only after you approve them (say \"merge it\")."}</p>

      {manage && (
        <section className={`${card} ${ready ? "" : "border-amber-200 bg-amber-50"}`}>
          {!ready && <p className="text-sm font-medium text-amber-900">Auto-fix isn&apos;t connected yet. Reports are saved here, but Claude can&apos;t start on them until GitHub is set up (GITHUB_BUG_TOKEN in Netlify, plus two GitHub secrets). The setup steps are in the project thread.</p>}
          <AutoFixSwitch on={autoFix === 1} />
          {session.user.role.key === "owner" && (
            <details className="text-sm">
              <summary className="cursor-pointer text-violet-700">GitHub key for the auto-fix (RYZEOS_BUG_KEY)</summary>
              <div className="mt-2 space-y-2">
                <p className="text-xs text-slate-500">Paste this into GitHub as the secret named RYZEOS_BUG_KEY. It lets the auto-fix read reports privately.</p>
                <CopyKey value={feedKey()} />
              </div>
            </details>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Open <span className="text-sm font-normal text-slate-400">{open.length}</span></h2>
        {!open.length && <p className="text-sm text-slate-500">No open bug reports. 🎉</p>}
        <ul className="divide-y divide-slate-100">{open.map(row)}</ul>
      </section>
      {!!done.length && (
        <section className={card}>
          <h2 className="font-semibold text-slate-900">Fixed and closed</h2>
          <ul className="divide-y divide-slate-100">{done.map(row)}</ul>
        </section>
      )}
      {manage && (
        <section className={card} data-testid="server-errors">
          <h2 className="font-semibold text-slate-900">Screens that didn&apos;t load <span className="text-sm font-normal text-slate-400">last 30 days</span></h2>
          {!errors.length && <p className="text-sm text-slate-500">None. 🎉</p>}
          <ul className="divide-y divide-slate-100">{errors.map((e) => (
            <li key={e.id} className="py-3">
              <details>
                <summary className="cursor-pointer text-sm text-slate-800"><b>{e.route}</b>{e.type === "action" ? " (saving)" : ""} · {e.who ?? "not signed in"} · {when(e.at)}
                  <span className="block text-xs text-slate-500">Error code {e.code}</span></summary>
                <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{`${e.message}\n${e.stack}\n${e.device}`}</pre>
              </details>
            </li>))}</ul>
        </section>
      )}
    </div>
  );
}
