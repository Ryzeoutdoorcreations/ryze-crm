/** Block or unblock someone's messages for yourself only. They aren't told. */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { chatSession } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { userId, block } = (await req.json().catch(() => ({}))) as { userId?: string; block?: boolean };
  if (!userId || userId === r.s.user.id) return Response.json({ error: "Pick someone else." }, { status: 400 });
  const key = { userId_blockedId: { userId: r.s.user.id, blockedId: userId } };
  if (block === false) await db.chatBlock.delete({ where: key }).catch(() => {});
  else await db.chatBlock.upsert({ where: key, update: {}, create: { userId: r.s.user.id, blockedId: userId } });
  await audit(r.s.user.id, "user", userId, block === false ? "chat_unblock" : "chat_block");
  return Response.json({ ok: true });
}
