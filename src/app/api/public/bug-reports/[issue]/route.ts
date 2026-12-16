/**
 * For the "Bug auto-fix" GitHub workflow (.github/workflows/bug-autofix.yml), with the RYZEOS_BUG_KEY secret:
 * GET reads the private details of the bug report behind GitHub issue #<issue>; POST records what the auto-fix found.
 */
import { detailsForIssue, feedKeyOk, recordResult } from "@/lib/bug-reports";

const issueOf = async (params: Promise<{ issue: string }>) => Number((await params).issue) || 0;

export async function GET(req: Request, { params }: { params: Promise<{ issue: string }> }) {
  if (!feedKeyOk(req.headers.get("x-ryze-key"))) return Response.json({ error: "Wrong or missing key" }, { status: 401 });
  const d = await detailsForIssue(await issueOf(params));
  return d ? Response.json(d) : Response.json({ error: "No RyzeOS bug report for that issue" }, { status: 404 });
}

export async function POST(req: Request, { params }: { params: Promise<{ issue: string }> }) {
  if (!feedKeyOk(req.headers.get("x-ryze-key"))) return Response.json({ error: "Wrong or missing key" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { outcome?: string; summary?: string; prNumber?: number | string | null; prUrl?: string | null } | null;
  if (!b?.outcome) return Response.json({ error: "outcome is required" }, { status: 400 });
  const prNumber = Number(b.prNumber) || null;
  const prUrl = typeof b.prUrl === "string" && b.prUrl.startsWith("https://github.com/") ? b.prUrl : null;
  const ok = await recordResult(await issueOf(params), { outcome: String(b.outcome), summary: String(b.summary ?? "").trim(), prNumber, prUrl });
  return ok ? Response.json({ ok: true }) : Response.json({ error: "No RyzeOS bug report for that issue" }, { status: 404 });
}
