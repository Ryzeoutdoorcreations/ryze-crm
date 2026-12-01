/** The Activity tab: recent @mentions and direct messages for this person. */
import { activity } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export const dynamic = "force-dynamic";

export async function GET() {
  const r = await chatSession();
  if ("error" in r) return r.error;
  return Response.json({ items: await activity(r.s, r.a) }, { headers: noStore });
}
