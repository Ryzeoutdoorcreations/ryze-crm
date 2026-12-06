"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { connectInstagram, disconnectInstagram, saveMetaApp } from "@/lib/instagram";

async function editor() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditSocial(s.perms)) redirect("/social");
  return s;
}

export async function connectInstagramAction(fd: FormData) {
  const s = await editor();
  let to: string;
  try {
    const name = await connectInstagram(String(fd.get("token") ?? ""), s.user.id);
    to = `/social?${new URLSearchParams({ ok: `Connected to @${name}. Scheduled posts will go out on time.` })}`;
  } catch (e) {
    to = `/social/connect?${new URLSearchParams({ error: (e as Error).message })}`;
  }
  revalidatePath("/social");
  redirect(to);
}

export async function disconnectInstagramAction() {
  const s = await editor();
  await disconnectInstagram(s.user.id);
  revalidatePath("/social");
  redirect("/social/connect?ok=Disconnected.+Nothing+will+post+until+you+connect+again.");
}

export async function saveMetaAppAction(fd: FormData) {
  const s = await editor();
  let to: string;
  try {
    await saveMetaApp({ appId: String(fd.get("appId") ?? ""), configId: String(fd.get("configId") ?? ""), appSecret: String(fd.get("appSecret") ?? "") }, s.user.id);
    to = `/social/connect?${new URLSearchParams({ ok: "Meta app saved. Now press Connect with Facebook." })}`;
  } catch (e) {
    to = `/social/connect?${new URLSearchParams({ error: (e as Error).message })}`;
  }
  redirect(to);
}
