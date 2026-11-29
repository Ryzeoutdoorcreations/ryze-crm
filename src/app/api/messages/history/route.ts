/** Older messages ("Load earlier"). */
import { history, openChannel } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const u = new URL(req.url);
  const ch = await openChannel(r.s, r.a, u.searchParams.get("c") ?? "");
  if (!ch) return Response.json({ error: "gone" }, { status: 404 });
  const before = new Date(u.searchParams.get("before") ?? "");
  return Response.json(await history(ch.id, isNaN(+before) ? undefined : before), { headers: noStore });
}
