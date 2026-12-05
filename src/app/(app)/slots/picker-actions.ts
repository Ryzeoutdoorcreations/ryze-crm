"use server";
import { getSession } from "@/lib/auth";
import { regionOf } from "@/lib/geo";
import { canSeeSlots, slotBoard, timeLabel } from "@/lib/open-slots";
import { azAt, todayAz, addDay, TZ } from "@/lib/events";

export type PickerSlot = { time: string; label: string; open: number; past: boolean; near: number };
export type PickerDay = { date: string; label: string; sub: string; open: number; closed: boolean; slots: PickerSlot[] };
export type PickerData = { days: PickerDay[]; region: string | null };

/** Open slots for the booking form: each day's times with what's still open, and how many are already booked in the lead's region. */
export async function loadOpenSlots(city?: string): Promise<PickerData | null> {
  const s = await getSession();
  if (!s || !canSeeSlots(s.perms, s.user.role.ownRecordsOnly)) return null;
  const region = regionOf(city?.trim() || null);
  const today = todayAz();
  const board = await slotBoard();
  return {
    region: region && region !== "Other" ? region : null,
    days: board.map((d) => ({
      date: d.date,
      label: d.date === today ? "Today" : d.date === addDay(today, 1) ? "Tomorrow" : azAt(d.date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" }),
      sub: azAt(d.date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" }),
      open: d.open,
      closed: d.capacity === 0,
      slots: d.slots.filter((x) => x.capacity > 0).map((x) => ({ time: x.time, label: timeLabel(x.time), open: x.open, past: x.past,
        near: region ? x.regions[region] ?? 0 : 0 })),
    })),
  };
}
