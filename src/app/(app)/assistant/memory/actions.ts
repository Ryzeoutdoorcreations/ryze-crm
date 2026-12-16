"use server";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { forgetMemory, saveMemory } from "@/lib/ai/memory";

const back = (k: "ok" | "err", msg: string) => redirect(`/assistant/memory?${k}=${encodeURIComponent(msg)}`);

export async function addMemoryAction(form: FormData) {
  const s = await requireAccess("ai");
  const text = String(form.get("text") ?? "");
  let err = "";
  try { await saveMemory(s, text, form.get("forEveryone") === "on"); } catch (e) { err = e instanceof Error ? e.message : "Couldn't save that."; }
  back(err ? "err" : "ok", err || "Saved. Onyx will remember it.");
}

export async function forgetMemoryAction(form: FormData) {
  const s = await requireAccess("ai");
  const gone = await forgetMemory(s, String(form.get("id") ?? ""));
  back(gone ? "ok" : "err", gone ? "Forgotten." : "That one isn't yours to delete.");
}
