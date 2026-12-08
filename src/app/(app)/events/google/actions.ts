"use server";
/** Events → Google calendar: pick the calendar, what's left out, sync now, disconnect. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { eventsGcalCalendars, eventsGcalDisconnect, patchEventsGcal, syncEventsCalendar } from "@/lib/events-google";

const back = (q: Record<string, string>): never => redirect(`/events/google?${new URLSearchParams(q)}`);
const refresh = () => { revalidatePath("/events", "layout"); revalidatePath("/slots"); };
const summary = (r: Awaited<ReturnType<typeof syncEventsCalendar>>) => {
  const parts = [r.added && `${r.added} new`, r.linked && `${r.linked} matched to events already in RyzeOS`, r.updated && `${r.updated} updated`,
    r.removed && `${r.removed} removed`, r.cancelled && `${r.cancelled} marked cancelled`].filter(Boolean);
  return parts.length ? `Synced: ${parts.join(", ")}.` : "Synced. Everything was already up to date.";
};

export async function eventsGcalSyncNowAction() {
  await requireAccess("events", "edit");
  const r = await syncEventsCalendar();
  refresh();
  if (r.error) back({ error: r.error });
  back({ ok: summary(r) });
}

export async function eventsGcalOptionsAction(f: FormData) {
  const { user } = await requireAccess("events", "edit");
  const calendarId = String(f.get("calendarId") ?? "").trim();
  const skipWords = String(f.get("skipWords") ?? "").replace(/\s+/g, " ").trim().slice(0, 1000);
  const needAddress = f.get("needAddress") === "on";
  const clearHidden = f.get("clearHidden") === "on";
  let calendarName: string | undefined;
  if (calendarId) {
    const cals = await eventsGcalCalendars().catch(() => []);
    calendarName = cals.find((c) => c.id === calendarId)?.name ?? calendarId;
  }
  await patchEventsGcal({ ...(calendarId ? { calendarId, calendarName } : {}), skipWords, needAddress, ...(clearHidden ? { ignored: [] } : {}), lastError: null }, user.id);
  await audit(user.id, "integration", "events_google_calendar", "options", { calendarId, needAddress, clearHidden });
  const r = await syncEventsCalendar();
  refresh();
  if (r.error) back({ error: r.error });
  back({ ok: `Saved. ${summary(r)}` });
}

export async function eventsGcalDisconnectAction() {
  const { user } = await requireAccess("events", "edit");
  await eventsGcalDisconnect(user.id);
  await audit(user.id, "integration", "events_google_calendar", "disconnect");
  refresh();
  back({ ok: "Disconnected. Events already pulled in stay in RyzeOS." });
}
