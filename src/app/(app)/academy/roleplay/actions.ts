"use server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { audiencesForSession } from "@/lib/academy-server";
import { endRoleplay, repSays, startRoleplay } from "@/lib/academy-roleplay";

async function me() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!audiencesForSession(s).includes("team")) redirect("/academy");
  return s;
}

export async function startRoleplayAction(formData: FormData) {
  const s = await me();
  const r = await startRoleplay(s, String(formData.get("scenarioId") ?? ""));
  if ("error" in r) redirect(`/academy/roleplay?err=${encodeURIComponent(r.error ?? "")}`);
  redirect(`/academy/roleplay/${r.id}`);
}

export async function sayAction(id: string, text: string) {
  const s = await me();
  return repSays(s, id, text);
}

export async function endRoleplayAction(id: string) {
  const s = await me();
  return endRoleplay(s, id);
}
