/** The call screen talks to this: get a pass to join, say you're in (which starts the transcript), ring people, end for everyone. */
import { getSession } from "@/lib/auth";
import { arrived, endForEveryone, joinMeeting, ringPeople } from "@/lib/meetings";
import { DailyError } from "@/lib/daily";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Sign in again to join." }, { status: 401 });
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { do?: string; people?: unknown };
  try {
    if (b.do === "join") return Response.json(await joinMeeting(s, id));
    if (b.do === "arrived") return Response.json(await arrived(s, id));
    if (b.do === "end") { await endForEveryone(s, id); return Response.json({ ok: true }); }
    if (b.do === "ring") { await ringPeople(s, id, Array.isArray(b.people) ? b.people.map(String).slice(0, 200) : []); return Response.json({ ok: true }); }
    return Response.json({ error: "Unknown request" }, { status: 400 });
  } catch (e) {
    if (e instanceof DailyError || !(e instanceof Error) || e.name !== "Error") {
      console.error("meeting", b.do, id, e);
      return Response.json({ error: "The video service didn't answer. Try again in a minute." }, { status: 502 });
    }
    return Response.json({ error: e.message }, { status: 400 });
  }
}
