"use server";
/** Onyx's confirm cards: the person tapped Confirm (or said yes in voice mode). Checks again as them, then saves. */
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { actionSchema, perform, reason, type ActionResult } from "@/lib/ai/actions";

export async function confirmOnyxAction(raw: unknown): Promise<ActionResult | { error: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  if (!can(s.perms, "ai")) return { error: "Onyx isn't turned on for your role." };
  const parsed = actionSchema.safeParse(raw);
  if (!parsed.success) return { error: "That card is out of date. Ask Onyx again." };
  try {
    const r = await perform(s, parsed.data);
    for (const p of ["/schedule", "/calendar", "/slots", "/leads", "/new-leads", "/pipeline", "/"]) revalidatePath(p);
    if (r.customerId) revalidatePath(`/customers/${r.customerId}`);
    return r;
  } catch (e) {
    if (typeof e === "object" && e !== null && "digest" in e) return { error: "You can't change that one." }; // notFound()/redirect from a shared check
    console.error("Onyx action failed", e);
    return { error: reason(e) };
  }
}
