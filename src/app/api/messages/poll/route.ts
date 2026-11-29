/** Live updates: the conversation list, plus new messages in the open conversation (polled every few seconds). */
import { markRead, openChannel, since, summaries } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { s, a } = r;
  const u = new URL(req.url);
  const c = u.searchParams.get("c"), after = u.searchParams.get("after"), looking = u.searchParams.get("v") === "1";
  let messages = undefined;
  if (c) {
    const ch = await openChannel(s, a, c);
    if (!ch) return Response.json({ error: "gone" }, { status: 404, headers: noStore });
    const t = after ? new Date(after) : null;
    messages = t && !isNaN(+t) ? await since(c, t) : [];
    if (looking) await markRead(c, s.user.id);
  }
  const sum = await summaries(s, a);
  return Response.json({ ...sum, messages, now: new Date().toISOString() }, { headers: noStore });
}
