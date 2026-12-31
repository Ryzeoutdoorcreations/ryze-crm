"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { saveStoryVideo } from "@/lib/text-media";
import { SETTING_DEFAULTS, setSetting } from "@/lib/settings";
import { CHANNELS, DEFAULT_MESSAGES, MESSAGE_KINDS, saveMessageSettings, type Channel, type MessageKind, type MessageTemplate } from "@/lib/customer-messages";

/** Owners/Admins (Settings), Office Staff (who control automations) and the Marketing Manager (Marketing edit). */
export async function requireMessagesAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "automations", "edit") && !can(s.perms, "marketing", "edit")) redirect("/");
  return s;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000);

export async function saveCustomerMessagesAction(f: FormData) {
  const s = await requireMessagesAdmin();
  const value = {} as Record<MessageKind, MessageTemplate>;
  for (const k of Object.keys(MESSAGE_KINDS) as MessageKind[]) {
    const d = DEFAULT_MESSAGES[k], channel = str(f, `${k}.channel`) as Channel;
    value[k] = { channel: channel in CHANNELS ? channel : d.channel, text: str(f, `${k}.text`) || d.text, subject: str(f, `${k}.subject`) || d.subject, email: str(f, `${k}.email`) || d.email };
  }
  await saveMessageSettings(value, s.user.id);
  await audit(s.user.id, "setting", "customers.autoMessages", "update", Object.fromEntries(Object.entries(value).map(([k, v]) => [k, v.channel])));
  revalidatePath("/settings/customer-messages");
  redirect(`/settings/customer-messages?ok=${encodeURIComponent("Customer messages saved.")}`);
}

/** Puts one message's wording back to the original. */
export async function resetCustomerMessageAction(f: FormData) {
  const s = await requireMessagesAdmin();
  const kind = str(f, "kind") as MessageKind;
  if (!(kind in MESSAGE_KINDS)) redirect("/settings/customer-messages");
  const { messageSettings } = await import("@/lib/customer-messages");
  const all = await messageSettings();
  all[kind] = { ...DEFAULT_MESSAGES[kind], channel: all[kind].channel };
  await saveMessageSettings(all, s.user.id);
  await audit(s.user.id, "setting", "customers.autoMessages", "reset", { kind });
  revalidatePath("/settings/customer-messages");
  redirect(`/settings/customer-messages?ok=${encodeURIComponent(`“${MESSAGE_KINDS[kind].label}” wording reset.`)}#${kind}`);
}

/** The company story video staff text from a conversation: loads a new one (if picked) and saves its wording. */
export async function saveStoryVideoAction(f: FormData) {
  const s = await requireMessagesAdmin();
  const file = f.get("video");
  const done = (q: string) => redirect(`/settings/customer-messages?${q}#story`);
  if (file instanceof File && file.size) {
    let error: string | null = null;
    try { const m = await saveStoryVideo(Buffer.from(await file.arrayBuffer()), s.user.id); await audit(s.user.id, "setting", "texts.storyVideo", "update", { id: m.id, sizeBytes: file.size }); }
    catch (e) { error = (e as Error).message; }
    if (error) done(`error=${encodeURIComponent(error)}`);
  }
  await setSetting("texts.storyText", str(f, "storyText").slice(0, 1000) || SETTING_DEFAULTS["texts.storyText"], s.user.id);
  revalidatePath("/settings/customer-messages");
  done(`ok=${encodeURIComponent("Company story video saved.")}`);
}

/** Takes the Company story button off the conversations. Texts already sent keep their video. */
export async function removeStoryVideoAction() {
  const s = await requireMessagesAdmin();
  await setSetting("texts.storyVideo", "", s.user.id);
  await audit(s.user.id, "setting", "texts.storyVideo", "remove", {});
  revalidatePath("/settings/customer-messages");
  redirect(`/settings/customer-messages?ok=${encodeURIComponent("Company story video removed.")}#story`);
}
