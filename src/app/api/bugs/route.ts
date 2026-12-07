/** Report a bug: the note, the screenshot (JPEG data URL, captured and/or drawn on) and what the phone was doing. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { createBugReport, type BugContext, type BugLog } from "@/lib/bug-reports";

const MAX_SHOT = 3 * 1024 * 1024;

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { note?: string; shot?: string | null; context?: BugContext; logs?: BugLog[] } | null;
  const note = String(body?.note ?? "").trim();
  if (note.length < 3) return Response.json({ error: "Write a few words about what went wrong." }, { status: 400 });
  // Ten an hour is plenty for a real person; stops a stuck button from flooding GitHub.
  const recent = await db.bugReport.count({ where: { userId: s.user.id, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
  if (recent >= 10) return Response.json({ error: "That's a lot of reports in an hour. Give it a bit, or tell the office directly." }, { status: 429 });
  let shot: Buffer | null = null;
  const m = typeof body?.shot === "string" ? /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(body.shot) : null;
  if (m) {
    shot = Buffer.from(m[2], "base64");
    if (shot.length > MAX_SHOT) return Response.json({ error: "The screenshot is too big. Try again without it." }, { status: 400 });
  }
  const r = await createBugReport(s.user, { note, shot, context: body?.context, logs: body?.logs });
  return Response.json({ id: r.id, number: r.number });
}
