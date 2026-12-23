"use server";
/** Video meetings: schedule, start now, change, cancel, and send out Onyx's recap. */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { cancelMeeting, deleteMeeting, endForEveryone, meetNow, openMeeting, scheduleMeeting, updateMeeting, type EditScope, type MeetingInput } from "@/lib/meetings";
import { retryRecap, sendRecap, type SendInput } from "@/lib/meetings-recap";
import type { Repeat } from "@/lib/time-off-repeat";

async function me() { const s = await getSession(); if (!s) redirect("/login"); return s; }
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const input = (f: FormData): MeetingInput => ({ title: str(f, "title"), agenda: str(f, "agenda"), day: str(f, "day"), start: str(f, "start"), end: str(f, "end"),
  peopleIds: f.getAll("people").map(String), record: f.get("record") === "1", shareRecording: f.get("shareRecording") === "1" });
const scopeOf = (f: FormData): EditScope => (str(f, "scope") === "following" ? "following" : "one");
function repeatOf(f: FormData): Repeat {
  const how = str(f, "repeat");
  if (!["week", "two", "workdays"].includes(how)) return { mode: "once" };
  return { mode: "weekly", weekdays: f.getAll("weekdays").map(Number), every: how === "two" ? 2 : 1, until: str(f, "until") };
}
export type FormState = { error?: string };
const refresh = () => { revalidatePath("/meetings"); revalidatePath("/schedule"); };

/** Save from the form. Problems come back to the form, so nothing typed is lost. */
export async function saveMeetingAction(_: FormState, f: FormData): Promise<FormState> {
  const s = await me(), id = str(f, "id");
  let to = "";
  try {
    if (str(f, "now") === "1") to = `/meetings/${(await meetNow(s, { title: str(f, "title"), peopleIds: f.getAll("people").map(String), record: f.get("record") === "1" })).id}?join=1`;
    else if (id) { await updateMeeting(s, id, input(f), scopeOf(f)); to = `/meetings/${id}`; }
    else to = `/meetings/${(await scheduleMeeting(s, input(f), repeatOf(f))).id}`;
  } catch (e) { return { error: (e as Error).message }; }
  refresh();
  redirect(to);
}
export async function cancelMeetingAction(f: FormData) {
  const s = await me(), id = str(f, "id");
  let error = "";
  try { await cancelMeeting(s, id, scopeOf(f)); } catch (e) { error = (e as Error).message; }
  refresh();
  redirect(error ? `/meetings/${id}?error=${encodeURIComponent(error)}` : "/meetings");
}
export async function deleteMeetingAction(f: FormData) {
  const s = await me(), id = str(f, "id");
  let error = "";
  try { await deleteMeeting(s, id); } catch (e) { error = (e as Error).message; }
  refresh();
  redirect(error ? `/meetings/${id}?error=${encodeURIComponent(error)}` : "/meetings?tab=past");
}
export async function endMeetingAction(f: FormData) {
  const s = await me(), id = str(f, "id");
  await endForEveryone(s, id);
  refresh(); revalidatePath(`/meetings/${id}`);
}
async function manage(id: string) { const s = await me(); const x = await openMeeting(s, id); if (!x?.access.manage) throw new Error("Only the host can do that."); return s; }
export async function retryRecapAction(f: FormData) {
  const id = str(f, "id");
  await manage(id);
  await retryRecap(id);
  revalidatePath(`/meetings/${id}`);
}
export async function sendRecapAction(id: string, p: SendInput): Promise<{ error?: string }> {
  try {
    const s = await manage(id);
    await sendRecap(id, s.user.id, { summary: String(p.summary ?? ""), plans: (p.plans ?? []).map((x) => ({ channelId: String(x.channelId), body: String(x.body) })),
      actions: (p.actions ?? []).map((a) => ({ id: a.id ? String(a.id) : undefined, title: String(a.title), detail: a.detail ? String(a.detail) : null, dueDay: a.dueDay ? String(a.dueDay) : null, assigneeIds: (a.assigneeIds ?? []).map(String) })) });
  } catch (e) { return { error: (e as Error).message }; }
  revalidatePath(`/meetings/${id}`);
  return {};
}
