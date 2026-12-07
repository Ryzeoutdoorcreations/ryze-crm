/** Send a message: text and/or photos (multipart form). */
import { openChannel, sendMessage } from "@/lib/chat";
import { chatSession } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  try {
    const f = await req.formData();
    const ch = await openChannel(r.s, r.a, String(f.get("channelId") ?? ""));
    if (!ch) return Response.json({ error: "That conversation is gone or you were removed from it." }, { status: 404 });
    const files = f.getAll("files").filter((x): x is File => typeof x === "object" && "arrayBuffer" in x);
    const msg = await sendMessage(r.s, ch, String(f.get("body") ?? ""), files, undefined, String(f.get("replyToId") ?? "") || null);
    return Response.json({ message: msg });
  } catch (e) {
    return Response.json({ error: (e as Error).message || "Couldn't send. Try again." }, { status: 400 });
  }
}
