"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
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
