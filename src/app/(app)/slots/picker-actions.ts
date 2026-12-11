"use server";
import { getSession } from "@/lib/auth";
import { regionOf } from "@/lib/geo";
import { areaFor, canSeeSlots, MAIN_AREA, outOfTownAreas, pickArea, slotBoard, timeLabel } from "@/lib/open-slots";
import { azAt, todayAz, addDay, TZ } from "@/lib/events";

export type PickerSlot = { time: string; label: string; open: number; past: boolean; near: number };
export type PickerDay = { date: string; label: string; sub: string; open: number; closed: boolean; slots: PickerSlot[] };
export type PickerData = {
  days: PickerDay[]; region: string | null;
  /** The board shown: "" = the usual Phoenix-area one, else an out-of-town area (Tucson) */
  area: { key: string; name: string };
  /** Every board there is, for the switch at the top (only out-of-town areas make it more than one) */
  areas: { key: string; name: string }[];
  /** The board the typed city belongs to (null = no city yet) */
  cityArea: string | null;
};

/**
 * Open slots for the booking form: each day's times with what's still open, and how many are already booked in the
 * lead's region. Out-of-town leads (Tucson) get their own board, picked from the city typed unless `area` is given.
 */
export async function loadOpenSlots(city?: string, area?: string | null): Promise<PickerData | null> {
  const s = await getSession();
  if (!s || !canSeeSlots(s.perms, s.user.role.ownRecordsOnly)) return null;
  const region = regionOf(city?.trim() || null);
  const areas = await outOfTownAreas();
  const cityArea = city?.trim() && region !== "Other" ? areaFor(areas, city) : null;
  const shown = area != null ? pickArea(areas, area) : pickArea(areas, cityArea ?? "");
  const today = todayAz();
  const board = await slotBoard(undefined, new Date(), shown.key);
  return {
    region: region && region !== "Other" ? region : null,
    area: { key: shown.key, name: shown.name },
    areas: [MAIN_AREA, ...areas].map((a) => ({ key: a.key, name: a.name })),
    cityArea,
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
