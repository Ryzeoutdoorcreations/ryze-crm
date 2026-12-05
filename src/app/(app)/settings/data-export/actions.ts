"use server";
import { createHmac } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { removeServiceKey, saveFeedState, saveServiceKey, sendToSheet, sheetIdFrom } from "@/lib/data-feed";

const PAGE = "/settings/data-export";
const back = (q: string): never => redirect(`${PAGE}?${q}`);
const msg = (k: "ok" | "error", m: string) => `${k}=${encodeURIComponent(m)}`;

async function requireOwner() {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings");
  return s;
}

export async function saveKeyAction(f: FormData) {
  const { user } = await requireOwner();
  let email: string;
  try { email = await saveServiceKey(String(f.get("key") ?? ""), user.id); }
  catch (e) { return back(msg("error", (e as Error).message)); }
  await audit(user.id, "DataExport", "google", "key_saved");
  back(msg("ok", `Key saved. Now share the Sheet with ${email} as an Editor.`));
}

export async function removeKeyAction() {
  const { user } = await requireOwner();
  await removeServiceKey();
  await audit(user.id, "DataExport", "google", "key_removed");
  back(msg("ok", "Google key removed. The nightly feed stops until a new one is saved."));
}

export async function saveSheetAction(f: FormData) {
  const { user } = await requireOwner();
  const id = sheetIdFrom(String(f.get("sheet") ?? ""));
  if (!id) back(msg("error", "Paste the Google Sheet's link (it has /spreadsheets/d/ in it)."));
  await saveFeedState({ sheetId: id! }, user.id);
  back(msg("ok", "Sheet saved."));
}

export async function toggleFeedAction(f: FormData) {
  const { user } = await requireOwner();
  const enabled = String(f.get("to")) === "on";
  await saveFeedState({ enabled }, user.id);
  back(msg("ok", enabled ? "Nightly feed is on." : "Nightly feed is off. Downloads still work."));
}

export async function sendNowAction() {
  const { user } = await requireOwner();
  // On Netlify the background worker does it (all six tables can take longer than one page request may run).
  if (process.env.NETLIFY && process.env.URL) {
    const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-data-feed").digest("hex");
    const res = await fetch(`${process.env.URL}/.netlify/functions/data-feed-background`, { method: "POST", headers: { "x-ryze-key": key } }).catch(() => null);
    await audit(user.id, "DataExport", "google", "send_now");
    back(res && res.status < 300 ? msg("ok", "Sending now. Refresh this page in a minute to see how it went.") : msg("error", "Couldn't start the send. Try again in a minute."));
  }
  const run = await sendToSheet(undefined, { fresh: true });
  await audit(user.id, "DataExport", "google", "send_now", { ok: run.ok });
  revalidatePath(PAGE);
  const failed = Object.entries(run.tables).filter(([, r]) => !r?.ok);
  back(run.ok ? msg("ok", "All six tables are in the Sheet.") : msg("error", `${failed.map(([n]) => n).join(", ")} didn't go through: ${failed[0]?.[1]?.error ?? "unknown error"}`));
}
