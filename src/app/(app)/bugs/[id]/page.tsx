import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { BUG_STATUS, BUG_STYLE, canManageBugs, type BugContext, type BugLog } from "@/lib/bug-reports";
import { BugActions } from "@/components/bugs/bug-buttons";

const card = "bg-white rounded-xl border border-slate-200 p-5 space-y-3";
const when = (d: Date) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Phoenix" }).format(d);
const STEPS = [["new", "Reported"], ["fixing", "Claude fixing"], ["fix_ready", "Fix ready"], ["fixed", "Live"]] as const;

export default async function BugPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const manage = canManageBugs(session.user.role.key);
  const b = await db.bugReport.findUnique({ where: { id }, select: { id: true, number: true, note: true, status: true, statusNote: true, context: true, logs: true, userId: true,
    issueNumber: true, issueUrl: true, prNumber: true, prUrl: true, createdAt: true, fixedAt: true, user: { select: { name: true } } } });
  if (!b || (!manage && b.userId !== session.user.id)) notFound();
  const hasShot = !!(await db.bugReport.count({ where: { id, shot: { not: null } } }));
  const c = (b.context ?? {}) as BugContext;
  const logs = (b.logs ?? []) as BugLog[];
  const stepAt = b.status === "needs_review" ? 1 : b.status === "closed" ? -1 : STEPS.findIndex(([k]) => k === b.status);
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/bugs" className="text-sm text-violet-700">← Bug reports</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Bug #{b.number}</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${BUG_STYLE[b.status] ?? ""}`}>{BUG_STATUS[b.status as keyof typeof BUG_STATUS] ?? b.status}</span>
      </div>

      <section className={card}>
        {stepAt >= 0 && (
          <ol className="grid grid-cols-4 gap-1 text-center text-[11px] sm:text-xs">
            {STEPS.map(([k, label], i) => (
              <li key={k} className="space-y-1">
                <span className={`block h-1.5 rounded-full ${i <= stepAt ? (b.status === "needs_review" && i === 1 ? "bg-red-400" : "bg-violet-600") : "bg-slate-200"}`} />
                <span className={i <= stepAt ? "font-medium text-slate-800" : "text-slate-400"}>{b.status === "needs_review" && i === 1 ? "Needs a person" : label}</span>
              </li>
            ))}
          </ol>
        )}
        {b.statusNote && <p className="whitespace-pre-line text-sm text-slate-700">{b.statusNote}</p>}
        {b.status === "fix_ready" && manage && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            To put this fix live, tell Claude <b>&quot;merge it&quot;</b> in the RyzeOS project, or open the pull request on GitHub and tap <b>Merge</b>. It&apos;s live a few minutes later, and {b.user?.name.split(/\s+/)[0] ?? "the reporter"} gets a notification.
          </div>
        )}
        {manage && (b.prUrl || b.issueUrl) && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {b.prUrl && <a href={b.prUrl} target="_blank" rel="noreferrer" className="font-medium text-violet-700">See the fix (pull request #{b.prNumber}) ↗</a>}
            {b.issueUrl && <a href={b.issueUrl} target="_blank" rel="noreferrer" className="text-slate-600">GitHub issue #{b.issueNumber} ↗</a>}
          </div>
        )}
        {manage && <BugActions id={b.id} status={b.status} hasIssue={!!b.issueNumber} />}
      </section>

      <section className={card}>
        <p className="text-xs text-slate-500">{b.user?.name ?? "Someone"}{c.role ? ` (${c.role})` : ""} · {when(b.createdAt)}</p>
        <p className="whitespace-pre-line text-slate-900">{b.note}</p>
        {hasShot && (
          <a href={`/api/bugs/${b.id}/shot`} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/bugs/${b.id}/shot`} alt="Screenshot sent with the report" className="mx-auto max-h-[70vh] rounded-lg border border-slate-200" />
          </a>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Where it happened</h2>
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-500">Screen</dt><dd className="break-all">{c.url ? <Link href={c.url} className="text-violet-700">{c.url}</Link> : "?"}</dd>
          <dt className="text-slate-500">Device</dt><dd>{c.inApp ? `RyzeOS app${c.appVersion ? ` ${c.appVersion}` : ""}` : "Web browser"} · {c.screen ?? "?"}{c.online === false ? " · offline" : ""}</dd>
          <dt className="text-slate-500">Look</dt><dd>{c.theme ?? "light"} mode</dd>
          {!!c.path?.length && <><dt className="text-slate-500">Before that</dt><dd className="break-all">{c.path.join(" → ")}</dd></>}
          {manage && <><dt className="text-slate-500">Browser</dt><dd className="break-all text-xs text-slate-500">{c.userAgent}</dd></>}
        </dl>
        {manage && (
          <details>
            <summary className="cursor-pointer text-sm text-violet-700">Recent errors on that device ({logs.length})</summary>
            {logs.length ? <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{logs.map((l) => `${l.at} [${l.kind}] ${l.text}`).join("\n")}</pre>
              : <p className="mt-2 text-sm text-slate-500">None captured.</p>}
          </details>
        )}
      </section>
    </div>
  );
}
