"use server";
/** My account → Google Calendar: sync now, choose what syncs, disconnect. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { gcalDisconnect, gcalSetOptions, syncGoogleCalendarFor } from "@/lib/google-calendar";

const back = (q: string): never => redirect(`/account?${q}#google-calendar`);
const me = async () => { const s = await getSession(); if (!s) redirect("/login"); return s; };
const refresh = () => { revalidatePath("/account"); revalidatePath("/schedule"); revalidatePath("/slots"); };

export async function googleSyncNowAction() {
  const s = await me();
  const r = await syncGoogleCalendarFor(s.user.id, Date.now() + 20_000);
  refresh();
  if (r.error) back(`error=${encodeURIComponent(r.error)}`);
  const parts = [r.added && `${r.added} added`, r.changed && `${r.changed} updated`, r.removed && `${r.removed} removed`].filter(Boolean);
  back(`ok=${encodeURIComponent(`Synced. ${parts.length ? `Google Calendar: ${parts.join(", ")}.` : "Google Calendar was already up to date."}${r.more ? " The rest follows in a few minutes." : ""}`)}`);
}

export async function googleOptionsAction(f: FormData) {
  const s = await me();
  const push = f.get("push") === "on", pull = f.get("pull") === "on";
  if (!push && !pull) back(`error=${encodeURIComponent("Keep at least one on, or tap Disconnect instead.")}`);
  await gcalSetOptions(s.user.id, { push, pull });
  await audit(s.user.id, "integration", "google_calendar", "options", { push, pull });
  if (push || pull) await syncGoogleCalendarFor(s.user.id, Date.now() + 15_000);
  refresh();
  back(`ok=${encodeURIComponent("Saved.")}`);
}

export async function googleDisconnectAction() {
  const s = await me();
  await gcalDisconnect(s.user.id);
  await audit(s.user.id, "integration", "google_calendar", "disconnect");
  refresh();
  back(`ok=${encodeURIComponent("Google Calendar disconnected. The RyzeOS calendar was removed from your Google account.")}`);
}
