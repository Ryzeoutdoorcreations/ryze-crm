/**
 * "Report a bug" (David 2026-12-07). Anyone can send a note + screenshot from the More menu (or a screen that crashed).
 * The report is saved here with what the phone was doing, and opens a GitHub issue on the ryze-crm repo labeled "autofix".
 * The "Bug auto-fix" GitHub workflow (.github/workflows/bug-autofix.yml) downloads the details, has Claude look into it,
 * and opens a pull request on branch bugfix/issue-<n>. Nothing goes live until David says "merge it": RyzeOS never merges.
 *
 * The ryze-crm repo is public, so the GitHub issue only says that a report came in. The note, screenshot and logs (which
 * can show customer names, addresses and prices) stay in RyzeOS; the workflow fetches them with the RYZEOS_BUG_KEY secret.
 *
 * Status: new → fixing (auto-fix running) → fix_ready (pull request open) → fixed (merged: live in a few minutes);
 *   needs_review: the auto-fix couldn't fix it on its own · closed: dismissed.
 * The workflow reports back when it finishes; syncBugReports() (every 10 minutes and when the Bug reports screen opens)
 * catches merges and anything missed.
 *
 * Netlify env vars: GITHUB_BUG_TOKEN (fine-grained token, ryze-crm only, Issues read/write + Pull requests read-only).
 * GITHUB_BUG_REPO is optional (defaults to Ryzeoutdoorcreations/ryze-crm).
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { notify } from "./notifications";
import { getSetting } from "./settings";

export const BUG_STATUS = {
  new: "Received",
  fixing: "Claude is fixing it",
  fix_ready: "Fix ready to approve",
  fixed: "Fixed",
  needs_review: "Needs a person",
  closed: "Closed",
} as const;
export type BugStatus = keyof typeof BUG_STATUS;
export const BUG_STYLE: Record<string, string> = {
  new: "bg-slate-100 text-slate-700",
  fixing: "bg-violet-100 text-violet-800",
  fix_ready: "bg-amber-100 text-amber-900",
  fixed: "bg-emerald-100 text-emerald-800",
  needs_review: "bg-red-100 text-red-800",
  closed: "bg-slate-100 text-slate-500",
};
export const OPEN_STATUSES: BugStatus[] = ["new", "fixing", "fix_ready", "needs_review"];

/** Owner and Admins see every report and can retry or close them. Everyone else sees their own. */
export const MANAGER_ROLES = ["owner", "general_manager"];
export const canManageBugs = (roleKey: string) => MANAGER_ROLES.includes(roleKey);

export const AUTOFIX_LABEL = "autofix";
export const BUG_LABEL = "ryzeos-bug";
export const NEEDS_HUMAN_LABEL = "needs-human";
export const bugRepo = () => process.env.GITHUB_BUG_REPO || "Ryzeoutdoorcreations/ryze-crm";
export const githubReady = () => !!process.env.GITHUB_BUG_TOKEN;
export const fixBranch = (issue: number) => `bugfix/issue-${issue}`;

const managerIds = async (except?: string) =>
  (await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: MANAGER_ROLES } }, ...(except ? { id: { not: except } } : {}) }, select: { id: true } })).map((u) => u.id);

// ───────────── GitHub ─────────────

async function gh<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`https://api.github.com/repos/${bugRepo()}${path}`, {
    ...init,
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${process.env.GITHUB_BUG_TOKEN}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "RyzeOS", ...(init.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return (r.status === 204 ? null : await r.json()) as T;
}

export type BugContext = { url?: string; title?: string; userAgent?: string; screen?: string; appVersion?: string | null; inApp?: boolean; online?: boolean; theme?: string; role?: string; reporter?: string; path?: string[] };
export type BugLog = { at: string; kind: string; text: string };

function issueBody(r: { id: string; number: number }) {
  return [
    `A teammate reported a bug in RyzeOS (bug report #${r.number}).`,
    "",
    "The details (what they wrote, the screenshot, the screen they were on and recent errors) are kept private in RyzeOS.",
    "The **Bug auto-fix** workflow downloads them with the `RYZEOS_BUG_KEY` secret and looks for a fix.",
    "",
    `<!-- ryzeos-bug:${r.id} -->`,
  ].join("\n");
}

/** The key the GitHub workflow sends to read a report and send back what it found. Derived from AUTH_SECRET. */
export const feedKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-bug-feed").digest("hex").slice(0, 40);
export function feedKeyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(feedKey()), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

const noFence = (s: string) => s.replace(/`{3,}/g, "'''");

/** What the workflow gets for issue #n: the report as Markdown for Claude, plus the screenshot (base64 JPEG). */
export async function detailsForIssue(issueNumber: number) {
  const r = await db.bugReport.findFirst({ where: { issueNumber }, select: { id: true, number: true, note: true, context: true, logs: true, shot: true, createdAt: true } });
  if (!r) return null;
  const c = (r.context ?? {}) as BugContext;
  const logs = (r.logs ?? []) as BugLog[];
  const lines = [
    `# RyzeOS bug report #${r.number}`,
    "",
    `Reported ${r.createdAt.toISOString()} by someone with the ${c.role ?? "unknown"} role.`,
    "",
    "## What they wrote",
    "",
    "```text",
    noFence(r.note),
    "```",
    "",
    "## Where",
    `- Screen: ${c.url ?? "?"}${c.title ? ` (${c.title})` : ""}`,
    `- Device: ${c.inApp ? `RyzeOS iPhone/iPad app${c.appVersion ? ` ${c.appVersion}` : ""}` : "web browser"}, ${c.screen ?? "?"}, ${c.theme ?? "light"} mode${c.online === false ? ", OFFLINE" : ""}`,
    `- User agent: ${c.userAgent ?? "?"}`,
    ...(c.path?.length ? [`- Screens before this: ${c.path.join(" -> ")}`] : []),
    `- Screenshot: ${r.shot ? "screenshot.jpg (next to this file)" : "none"}`,
    "",
    "## Recent errors on that device",
    "",
    logs.length ? ["```text", noFence(logs.map((l) => `${l.at} [${l.kind}] ${l.text}`).join("\n")).slice(0, 8000), "```"].join("\n") : "None captured.",
  ];
  const markdown = lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  return { id: r.id, number: r.number, markdown, screenshot: r.shot ? Buffer.from(r.shot).toString("base64") : null };
}

/** The workflow's answer: "fixed" (it opened a pull request), "needs_human" (with a plain-English summary), or "merged". */
export async function recordResult(issueNumber: number, result: { outcome: string; summary: string; prNumber?: number | null; prUrl?: string | null }) {
  const r = await db.bugReport.findFirst({ where: { issueNumber }, select: { id: true, number: true, status: true, userId: true } });
  if (!r) return false;
  // The fix's pull request was merged (the workflow's second job): live in a few minutes, tell whoever reported it.
  if (result.outcome === "merged") {
    if (r.status === "fixed") return true;
    await db.bugReport.update({ where: { id: r.id }, data: { status: "fixed", fixedAt: new Date(), checkedAt: new Date(),
      statusNote: `The fix was approved and merged${result.prNumber ? ` (pull request #${result.prNumber})` : ""}. It's live on ryzeos.net within a few minutes.`,
      ...(result.prNumber ? { prNumber: result.prNumber, prUrl: result.prUrl ?? null } : {}) } });
    if (r.userId) await notify([r.userId], "bug", { title: `🐞 Bug #${r.number} is fixed`, body: "The fix is going live on RyzeOS now. Thanks for reporting it!", url: `/bugs/${r.id}` }, { alert: "bug_fixed" });
    return true;
  }
  const pr = result.outcome === "fixed" && result.prNumber ? result.prNumber : null;
  const next: BugStatus = pr ? "fix_ready" : "needs_review";
  await db.bugReport.update({ where: { id: r.id }, data: { status: next, statusNote: result.summary.slice(0, 2000) || null, prNumber: pr, prUrl: pr ? (result.prUrl ?? null) : null, checkedAt: new Date() } });
  if (r.status !== next) {
    await notify(await managerIds(), "bug", next === "fix_ready"
      ? { title: `🐞 Fix ready for bug #${r.number}`, body: "Claude made a fix. Approve it to put it live.", url: `/bugs/${r.id}` }
      : { title: `🐞 Bug #${r.number} needs a person`, body: result.summary.slice(0, 200), url: `/bugs/${r.id}` }, { alert: "bug_update" });
  }
  return true;
}

/** Opens the GitHub issue for a report (labeled autofix when auto-fix is on, which starts the workflow). */
export async function openIssue(id: string, opts: { autofix?: boolean } = {}) {
  const r = await db.bugReport.findUnique({ where: { id }, select: { id: true, number: true, issueNumber: true } });
  if (!r || r.issueNumber) return r?.issueNumber ?? null;
  if (!githubReady()) {
    await db.bugReport.update({ where: { id }, data: { statusNote: "Saved. GitHub isn't connected yet, so the auto-fix hasn't started." } });
    return null;
  }
  const autofix = opts.autofix ?? (await getSetting("bugs.autoFix")) === 1;
  try {
    const issue = await gh<{ number: number; html_url: string }>("/issues", { method: "POST", body: JSON.stringify({
      title: `RyzeOS bug report #${r.number}`, body: issueBody(r), labels: autofix ? [BUG_LABEL, AUTOFIX_LABEL] : [BUG_LABEL],
    }) });
    await db.bugReport.update({ where: { id }, data: { issueNumber: issue.number, issueUrl: issue.html_url, status: autofix ? "fixing" : "new",
      statusNote: autofix ? "Claude is looking into it. A fix shows up here for David to approve." : "Logged. Auto-fix is off, so an Owner or Admin taps Fix it to start." } });
    return issue.number;
  } catch (e) {
    console.error("bug report: GitHub issue failed", e);
    await db.bugReport.update({ where: { id }, data: { statusNote: `Saved, but GitHub didn't take it: ${String((e as Error).message).slice(0, 200)}` } });
    return null;
  }
}

/** Starts (or restarts) the auto-fix on a report: adds the autofix label again, which runs the workflow again. */
export async function startFix(id: string) {
  const r = await db.bugReport.findUnique({ where: { id }, select: { issueNumber: true } });
  if (!r) return;
  if (!r.issueNumber) { await openIssue(id, { autofix: true }); return; }
  const n = r.issueNumber;
  await gh(`/issues/${n}/labels/${AUTOFIX_LABEL}`, { method: "DELETE" }).catch(() => {});
  await gh(`/issues/${n}/labels/${NEEDS_HUMAN_LABEL}`, { method: "DELETE" }).catch(() => {});
  await gh(`/issues/${n}`, { method: "PATCH", body: JSON.stringify({ state: "open" }) }).catch(() => {});
  await gh(`/issues/${n}/labels`, { method: "POST", body: JSON.stringify({ labels: [AUTOFIX_LABEL] }) });
  await db.bugReport.update({ where: { id }, data: { status: "fixing", fixedAt: null, statusNote: "Claude is taking another look." } });
}

export async function closeReport(id: string, byName: string) {
  const r = await db.bugReport.update({ where: { id }, data: { status: "closed", statusNote: `Closed by ${byName}.` }, select: { issueNumber: true } });
  if (r.issueNumber && githubReady()) await gh(`/issues/${r.issueNumber}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "not_planned" }) }).catch(() => {});
}

export async function markFixed(id: string, byName: string) {
  const r = await db.bugReport.update({ where: { id }, data: { status: "fixed", fixedAt: new Date(), statusNote: `Marked fixed by ${byName}.` }, select: { id: true, number: true, userId: true, issueNumber: true } });
  if (r.issueNumber && githubReady()) await gh(`/issues/${r.issueNumber}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "completed" }) }).catch(() => {});
  if (r.userId) await notify([r.userId], "bug", { title: `🐞 Bug #${r.number} is fixed`, body: "Thanks for reporting it!", url: `/bugs/${r.id}` }, { alert: "bug_fixed" });
}

// ───────────── New report ─────────────

const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);

export async function createBugReport(user: { id: string; name: string; role: { key: string; name: string } }, input: { note: string; shot?: Buffer | null; context?: BugContext; logs?: BugLog[] }) {
  const c = input.context ?? {};
  const context: BugContext = {
    url: clip(c.url, 500), title: clip(c.title, 200), userAgent: clip(c.userAgent, 400), screen: clip(c.screen, 60),
    appVersion: c.appVersion ? clip(c.appVersion, 40) : null, inApp: !!c.inApp, online: c.online !== false,
    theme: clip(c.theme, 20), path: (Array.isArray(c.path) ? c.path : []).slice(-6).map((p) => clip(p, 200)),
    role: user.role.name, reporter: user.name.split(/\s+/)[0],
  };
  const logs = (Array.isArray(input.logs) ? input.logs : []).slice(-40).map((l) => ({ at: clip(l?.at, 40), kind: clip(l?.kind, 20), text: clip(l?.text, 600) }));
  const r = await db.bugReport.create({ data: { userId: user.id, note: input.note.slice(0, 5000), shot: input.shot ?? null, context, logs }, select: { id: true, number: true } });
  await openIssue(r.id);
  await notify(await managerIds(user.id), "bug", { title: `🐞 Bug report #${r.number} from ${user.name.split(/\s+/)[0]}`, body: input.note.slice(0, 200), url: `/bugs/${r.id}` }, { alert: "bug_report", actorId: user.id });
  return r;
}

// ───────────── Keeping status up to date ─────────────

type Pull = { number: number; html_url: string; state: string; merged_at: string | null };
type Issue = { state: string; labels: { name: string }[] };

/** Checks GitHub for every open report: pull request opened or merged, the auto-fix gave up, or the issue was closed. */
export async function syncBugReports(opts: { minAgeMs?: number } = {}) {
  if (!githubReady()) return { checked: 0, changed: 0 };
  const stale = new Date(Date.now() - (opts.minAgeMs ?? 0));
  const open = await db.bugReport.findMany({ where: { issueNumber: { not: null }, status: { in: OPEN_STATUSES }, OR: [{ checkedAt: null }, { checkedAt: { lt: stale } }] },
    select: { id: true, number: true, userId: true, status: true, issueNumber: true, prNumber: true }, take: 30, orderBy: { createdAt: "desc" } });
  const owner = bugRepo().split("/")[0];
  let changed = 0;
  for (const r of open) {
    try {
      const n = r.issueNumber!;
      const [pulls, issue] = await Promise.all([
        gh<Pull[]>(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${fixBranch(n)}`)}&per_page=5`),
        gh<Issue>(`/issues/${n}`),
      ]);
      const pr = pulls.find((p) => p.merged_at) ?? pulls.find((p) => p.state === "open") ?? null;
      const labels = issue.labels.map((l) => l.name);
      let next = r.status as BugStatus;
      let note: string | undefined;
      if (pr?.merged_at) { next = "fixed"; note = `The fix was approved and merged (pull request #${pr.number}). It's live on ryzeos.net within a few minutes.`; }
      else if (pr) { if (r.status !== "fix_ready") { next = "fix_ready"; note = `Claude made a fix (pull request #${pr.number}). It goes live once David approves it.`; } }
      else if (labels.includes(NEEDS_HUMAN_LABEL)) { if (r.status !== "needs_review") { next = "needs_review"; note = "The auto-fix couldn't fix this on its own."; } }
      else if (issue.state === "closed") { next = "closed"; note = "Closed on GitHub."; }
      else if (labels.includes(AUTOFIX_LABEL) && r.status === "new") next = "fixing";
      const moved = next !== r.status;
      await db.bugReport.update({ where: { id: r.id }, data: { checkedAt: new Date(), ...(pr ? { prNumber: pr.number, prUrl: pr.html_url } : {}),
        ...(moved ? { status: next, ...(note ? { statusNote: note } : {}), fixedAt: next === "fixed" ? new Date() : null } : {}) } });
      if (!moved) continue;
      changed++;
      const url = `/bugs/${r.id}`;
      if (next === "fixed" && r.userId) await notify([r.userId], "bug", { title: `🐞 Bug #${r.number} is fixed`, body: "The fix is going live on RyzeOS now. Thanks for reporting it!", url }, { alert: "bug_fixed" });
      if (next === "fix_ready") await notify(await managerIds(), "bug", { title: `🐞 Fix ready for bug #${r.number}`, body: "Claude made a fix. Approve it to put it live.", url }, { alert: "bug_update" });
      if (next === "needs_review") await notify(await managerIds(), "bug", { title: `🐞 Bug #${r.number} needs a person`, body: note ?? "", url }, { alert: "bug_update" });
    } catch (e) { console.error("bug sync", r.id, e); }
  }
  return { checked: open.length, changed };
}
