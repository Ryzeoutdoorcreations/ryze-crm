"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { practice } from "@/lib/carter/live";
import { deleteCard, saveCard } from "@/lib/carter/training";
import { requireCommandCenter } from "@/lib/command-center/access";

const PAGE = "/command-center/carter/training";

export async function saveCardAction(f: FormData) {
  const { user } = await requireCommandCenter();
  let q = "?done=Saved. Carter uses it from his next text.";
  try {
    const card = { id: String(f.get("id") ?? ""), when: String(f.get("when") ?? ""), how: String(f.get("how") ?? "") };
    await saveCard(card, user.id);
    await audit(user.id, "setting", "carter.training", card.id ? "update" : "create", { when: card.when });
  } catch (e) { q = `?error=${encodeURIComponent((e as Error).message)}`; }
  revalidatePath(PAGE);
  redirect(PAGE + q);
}

export async function deleteCardAction(f: FormData) {
  const { user } = await requireCommandCenter();
  const id = String(f.get("id") ?? "");
  await deleteCard(id, user.id);
  await audit(user.id, "setting", "carter.training", "delete", { id });
  revalidatePath(PAGE);
  redirect(`${PAGE}?done=Deleted.`);
}

export type Turn = { from: "customer" | "carter"; text: string; signal?: string | null; why?: string | null };
/** One practice answer. Nothing is texted. */
export async function practiceAction(turns: Turn[]): Promise<{ turn?: Turn; error?: string }> {
  await requireCommandCenter();
  try {
    const r = await practice(turns.map((t) => ({ from: t.from === "carter" ? "carter" : "customer", text: String(t.text) })));
    return { turn: { from: "carter", text: r.text, signal: r.signal, why: r.why } };
  } catch (e) {
    console.error("carter practice", e);
    return { error: e instanceof Error && e.message.length < 160 ? e.message : "Carter couldn't answer right now. Try again." };
  }
}
