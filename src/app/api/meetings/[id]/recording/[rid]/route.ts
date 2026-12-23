/** Watch a recording: checks the person may, then sends them to Daily's short-lived link. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { openMeeting } from "@/lib/meetings";
import { dailyReady, recordingLink } from "@/lib/daily";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Sign in first", { status: 401 });
  const { id, rid } = await params;
  const x = await openMeeting(s, id);
  if (!x?.access.recording) return new Response("Not found", { status: 404 });
  const r = await db.meetingRecording.findFirst({ where: { id: rid, meetingId: id, ready: true } });
  if (!r || !(await dailyReady())) return new Response("Not found", { status: 404 });
  try {
    return new Response(null, { status: 302, headers: { Location: await recordingLink(r.id), "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("recording link", rid, e);
    return new Response("The recording couldn't be opened right now.", { status: 502 });
  }
}
