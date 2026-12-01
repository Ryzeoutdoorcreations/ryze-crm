/** The Search tab: messages containing the typed words, only in conversations this person can open. */
import { searchMessages } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 100);
  return Response.json({ items: await searchMessages(r.s, r.a, q) }, { headers: noStore });
}
