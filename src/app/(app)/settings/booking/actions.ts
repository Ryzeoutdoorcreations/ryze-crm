"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBookingConfig } from "@/lib/booking";
import { requireMessagesAdmin } from "../customer-messages/actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const lines = (s: string) => s.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);

/** "9", "9:30", "9:30 AM", "5:30pm", "17:30" → "HH:MM" (24-hour), or null. */
function parseTime(t: string): string | null {
  const m = t.toLowerCase().replace(/\s+/g, "").match(/^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0), ap = m[3]?.[0];
  if (min > 59 || h > 23) return null;
  if (ap) { if (h < 1 || h > 12) return null; if (ap === "p" && h !== 12) h += 12; if (ap === "a" && h === 12) h = 0; }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export async function saveBookingAction(f: FormData) {
  const s = await requireMessagesAdmin();
  const timesIn = lines(str(f, "times"));
  const times = timesIn.map(parseTime);
  const bad = timesIn.filter((_, i) => !times[i]);
  if (bad.length) redirect(`/settings/booking?error=${encodeURIComponent(`Couldn't read the time "${bad[0]}". Use a time like 9:00 AM or 3:30 PM.`)}`);
  const closed = lines(str(f, "closedDates"));
  const badDate = closed.find((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d));
  if (badDate) redirect(`/settings/booking?error=${encodeURIComponent(`Couldn't read the date "${badDate}". Pick dates with the date box.`)}`);
  await saveBookingConfig({
    enabled: f.get("enabled") === "1",
    days: f.getAll("days").map(Number),
    times: times as string[],
    perSlot: Number(str(f, "perSlot")) || 0,
    minNoticeHours: Number(str(f, "minNoticeHours")),
    daysAhead: Number(str(f, "daysAhead")),
    minutes: Number(str(f, "minutes")),
    closedDates: closed,
    services: str(f, "services").split("\n").map((x) => x.trim()).filter(Boolean),
  }, s.user.id);
  revalidatePath("/settings/booking"); revalidatePath("/book");
  redirect(`/settings/booking?ok=${encodeURIComponent("Online booking saved.")}`);
}
