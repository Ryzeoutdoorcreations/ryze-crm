"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sendText } from "@/lib/texting";

/** Text a client from their page; the message is logged on their Activity. */
export async function sendClientTextAction(customerId: string, body: string): Promise<{ error?: string }> {
  const session = await requireAccess("customers", "edit");
  await assertCustomer(session, customerId);
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { phone: true, displayName: true } });
  if (!c?.phone) return { error: "This client has no phone number." };
  try {
    const r = await sendText(c.phone, body, c.displayName);
    await db.activity.create({ data: { type: "text", body: `Text sent: ${body.trim()}`, customerId, userId: session.user.id } });
    await audit(session.user.id, "customer", customerId, "text", { messageId: r.id });
  } catch (e) { return { error: (e as Error).message }; }
  revalidatePath(`/customers/${customerId}`);
  return {};
}
