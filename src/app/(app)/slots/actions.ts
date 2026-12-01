"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { siteUrl } from "@/lib/email";
import { chatAccess, fillTeamChannel, openChannel, sendMessage } from "@/lib/chat";
import { canManageSlots, saveSlotConfig, slotBoard, slotConfig, slotsText } from "@/lib/open-slots";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const back = (q: Record<string, string>, path = "/slots") => redirect(`${path}?${new URLSearchParams(q)}`);

async function manager() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageSlots(s)) redirect("/slots?error=" + encodeURIComponent("Only managers can change the open slots."));
  return s;
}

/** Edit page: the start times, and how many appointments each takes on each day of the week. */
export async function saveWeekAction(f: FormData) {
  const s = await manager();
  // Rows are numbered so a count stays with its row when the time on that row changes. An empty time drops the row.
  const rows = f.getAll("row").map(String);
  const kept = rows.map((r) => ({ r, time: String(f.get(`time_${r}`) ?? "") })).filter((x) => HHMM.test(x.time));
  const times = [...new Set(kept.map((x) => x.time))];
  if (!times.length) back({ error: "Add at least one start time." }, "/slots/edit");
  const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d),
    Object.fromEntries(kept.map((x) => [x.time, Number(f.get(`c_${d}_${x.r}`) ?? 0)]))]));
  await saveSlotConfig({ times, week, daysAhead: Number(f.get("daysAhead") ?? 6) }, s.user.id);
  revalidatePath("/slots");
  back({ ok: "Saved. The board uses the new numbers now." });
}

/** One date only (a rep is off, a holiday): its own numbers, or back to the usual week. */
export async function saveDayAction(f: FormData) {
  const s = await manager();
  const date = String(f.get("date") ?? "");
  if (!YMD.test(date)) back({ error: "Pick a day." });
  const cfg = await slotConfig();
  const dates = { ...cfg.dates };
  if (f.get("reset")) delete dates[date];
  else dates[date] = Object.fromEntries(cfg.times.map((t) => [t, Number(f.get(`c_${t}`) ?? 0)]));
  await saveSlotConfig({ dates }, s.user.id);
  revalidatePath("/slots");
  back({ ok: f.get("reset") ? "That day is back to the usual numbers." : "Saved for that day." });
}

/** Posts the board into a Messages channel (everyone in it gets a notification), like the old Slack post. */
export async function postSlotsAction(f: FormData) {
  const s = await manager();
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
  if (!ch) back({ error: "Pick a channel you're in." });
  await sendMessage(s, ch!, slotsText(await slotBoard(), `${siteUrl()}/slots`), []);
  revalidatePath("/messages", "layout");
  back({ ok: `Posted in #${ch!.name}.` });
}
