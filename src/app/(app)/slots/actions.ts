"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { siteUrl } from "@/lib/email";
import { chatAccess, fillTeamChannel, openChannel, sendMessage } from "@/lib/chat";
import { addDay, todayAz } from "@/lib/events";
import { AREA_CHOICES, MAX_DATE_AHEAD, canManageSlots, outOfTownAreas, pickArea, saveOutOfTownAreas, saveSlotConfig, slotBoard, slotConfig, slotsText } from "@/lib/open-slots";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const back = (q: Record<string, string>, path = "/slots") => redirect(`${path}?${new URLSearchParams(q)}`);

/** The board a form is for: "" = the usual Phoenix-area one, else an out-of-town area that's still turned on. */
async function formArea(f: FormData) {
  const a = pickArea(await outOfTownAreas(), String(f.get("area") ?? ""));
  return { key: a.key, name: a.name, q: (a.key ? { area: a.key } : {}) as Record<string, string> };
}

async function manager() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageSlots(s)) redirect("/slots?error=" + encodeURIComponent("Only managers can change the open slots."));
  return s;
}

/** Rows of "time + how many" from a form; a row with no time or 0 is dropped. The same time twice adds up. */
function dayRows(f: FormData, prefix: string) {
  const out: Record<string, number> = {};
  for (const r of f.getAll(`${prefix}row`).map(String)) {
    const t = String(f.get(`${prefix}t_${r}`) ?? ""), n = Math.round(Number(f.get(`${prefix}n_${r}`) ?? 0));
    if (HHMM.test(t) && n > 0) out[t] = Math.min(50, (out[t] ?? 0) + n);
  }
  return out;
}

/** Edit page: each day of the week's own start times and how many appointments each takes. */
export async function saveWeekAction(f: FormData) {
  const s = await manager();
  const area = await formArea(f);
  const own = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), dayRows(f, `d${d}_`)]));
  // "Same as Monday" etc. copies another day's rows as they were entered on this save.
  const week = Object.fromEntries(Object.keys(own).map((d) => {
    const from = String(f.get(`copy_${d}`) ?? "");
    return [d, from && from !== d && own[from] ? own[from] : own[d]];
  }));
  if (!Object.values(week).some((m) => Object.keys(m).length)) back({ ...area.q, error: "Add at least one start time on at least one day." }, "/slots/edit");
  const saved = await saveSlotConfig({ week, daysAhead: Number(f.get("daysAhead") ?? 6) }, s.user.id, area.key);
  revalidatePath("/slots");
  revalidatePath("/settings/booking");
  // A date with its own one-day times keeps them; say so, or it looks like the save didn't work for that day.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const kept = Object.keys(saved.dates).filter((d) => d >= today).sort()
    .map((d) => new Date(`${d}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" }));
  back({ ...area.q, ok: `Saved${area.key ? ` for ${area.name}` : ""}. The board uses the new times now.${kept.length ? ` ${kept.join(", ")} still ${kept.length === 1 ? "has its" : "have their"} own one-day times: tap "Back to usual" on ${kept.length === 1 ? "that day" : "those days"} to use these.` : ""}` });
}

/** One date only (a rep is off, a holiday, different hours): its own times and numbers, or back to the usual week. */
export async function saveDayAction(f: FormData) {
  const s = await manager();
  const area = await formArea(f);
  const date = String(f.get("date") ?? "");
  const today = todayAz();
  if (!YMD.test(date) || date < today || date > addDay(today, MAX_DATE_AHEAD)) back({ ...area.q, error: "Pick a day from today up to a year out." });
  // Saved from "Set any date": come back to that date so it's easy to do the next one.
  const q = f.get("pick") ? { ...area.q, day: date } : area.q;
  const cfg = await slotConfig(area.key);
  const dates = { ...cfg.dates };
  if (f.get("reset")) delete dates[date];
  else dates[date] = dayRows(f, "");
  await saveSlotConfig({ dates }, s.user.id, area.key);
  revalidatePath("/slots");
  back({ ...q, ok: f.get("reset") ? "That day is back to its usual times." : Object.keys(dates[date] ?? {}).length ? "Saved for that day." : "That day is closed." });
}

/** Edit page: put one date's own times back to that weekday's usual times. */
export async function clearDayAction(date: string, areaKey = "") {
  const s = await manager();
  const area = pickArea(await outOfTownAreas(), areaKey).key;
  const cfg = await slotConfig(area);
  if (YMD.test(date) && cfg.dates[date]) {
    const dates = { ...cfg.dates };
    delete dates[date];
    await saveSlotConfig({ dates }, s.user.id, area);
    revalidatePath("/slots");
  }
  redirect(`/slots/edit?cleared=${date}${area ? `&area=${area}` : ""}`);
}

/** Posts the board into a Messages channel (everyone in it gets a notification), like the old Slack post. */
export async function postSlotsAction(f: FormData) {
  const s = await manager();
  const area = await formArea(f);
  const a = await chatAccess(s);
  let channelId = String(f.get("channelId") ?? "");
  if (channelId === "new") {
    const existing = await db.chatChannel.findFirst({ where: { kind: "channel", name: "open-slots", archivedAt: null }, select: { id: true } });
    if (existing) channelId = existing.id;
    else {
      const ch = await db.chatChannel.create({ data: { kind: "channel", name: "open-slots", visibility: "team", createdById: s.user.id,
        description: "How many appointments we still need, by day and time. Tap the link to book one.", members: { create: [{ userId: s.user.id }] } } });
      await fillTeamChannel(ch.id);
      await audit(s.user.id, "chat_channel", ch.id, "create", { name: "open-slots", visibility: "team" });
      channelId = ch.id;
    }
  }
  const ch = await openChannel(s, a, channelId);
  if (!ch) back({ ...area.q, error: "Pick a channel you're in." });
  await sendMessage(s, ch!, slotsText(await slotBoard(undefined, undefined, area.key), `${siteUrl()}/slots${area.key ? `?area=${area.key}` : ""}`, area.key ? area.name : undefined), []);
  revalidatePath("/messages", "layout");
  back({ ...area.q, ok: `Posted in #${ch!.name}.` });
}

/** Which far-away regions get their own booking board (Tucson to start, David 2026-12-11). */
export async function saveAreasAction(f: FormData) {
  const s = await manager();
  const regions = f.getAll("region").map(String).filter((r) => AREA_CHOICES.includes(r));
  await saveOutOfTownAreas(regions, s.user.id);
  revalidatePath("/slots");
  back({ ok: regions.length ? `Out-of-town boards: ${regions.join(", ")}.` : "No out-of-town boards. Every appointment uses the one board." }, "/slots/edit");
}
