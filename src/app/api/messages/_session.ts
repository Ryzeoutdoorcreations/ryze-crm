import "server-only";
import { getSession } from "@/lib/auth";
import { chatAccess } from "@/lib/chat";

/** Signed in and allowed to use Messages, or a JSON error to send back. */
export async function chatSession() {
  const s = await getSession();
  if (!s) return { error: Response.json({ error: "Please sign in again." }, { status: 401 }) } as const;
  const a = await chatAccess(s);
  if (!a.allowed) return { error: Response.json({ error: "Messages aren't turned on for you." }, { status: 403 }) } as const;
  return { s, a } as const;
}
export const noStore = { "Cache-Control": "no-store" };
