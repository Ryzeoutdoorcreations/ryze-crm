"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { requireCommandCenter } from "@/lib/command-center/access";
import { approveMessage, carterTick, giveBack, setCase, skipMessage, startPhoneTest, takeOver } from "@/lib/carter/live";
import { setSetting } from "@/lib/settings";

const PAGE = "/command-center/carter";
/** Back to the board with what happened, good or bad. */
async function run(work: () => Promise<string>) {
  let q: string;
  try { q = `?done=${encodeURIComponent(await work())}`; } catch (e) { q = `?error=${encodeURIComponent((e as Error).message)}`; }
  revalidatePath(PAGE);
  redirect(PAGE + q);
}
const id = (f: FormData) => String(f.get("id") ?? "");

const SWITCHES = { on: "Carter", all: "Taking every deal past 72 hours", sending: "Sending to customers" } as const;
export async function switchAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => {
    const key = String(f.get("key")) as keyof typeof SWITCHES;
    if (!Object.hasOwn(SWITCHES, key)) throw new Error("Unknown switch.");
    const value = f.get("value") === "1" ? 1 : 0;
    if (key === "sending" && value && f.get("checked") !== "on") throw new Error("Tick the box first: your customers agreed to get texts from Ryze.");
    await setSetting(`carter.${key}`, value, user.id);
    await audit(user.id, "setting", `carter.${key}`, "update", { value });
    return `${SWITCHES[key]} is ${value ? "on" : "off"}.`;
  });
}

export async function approveAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => {
    const m = await approveMessage(id(f), String(f.get("body") ?? ""), user.id);
    if (m.status === "sent") return m.error ?? "Text sent.";
    if (m.status === "approved") return `Approved. It goes out ${m.sendAt!.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "long", hour: "numeric", minute: "2-digit" })}.`;
    throw new Error(`Not sent: ${m.error ?? "something went wrong"}`);
  });
}

export async function skipAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => { await skipMessage(id(f), user.id); return "Skipped. Carter writes again on the next checkpoint."; });
}

export async function takeOverAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => ((await takeOver(id(f), user.id)) ? "Carter has the deal." : "Carter already had this deal."));
}

export async function caseAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => {
    const to = String(f.get("to"));
    if (to === "rep") { await giveBack(id(f), user.id); return "The deal is back on the rep's name."; }
    if (to === "active") await setCase(id(f), "active", null, user.id);
    else if (to === "paused") await setCase(id(f), "paused", `${user.name} took over`, user.id);
    else await setCase(id(f), "closed", `Closed by ${user.name}`, user.id);
    return to === "active" ? "Carter is back on the deal." : to === "paused" ? "Paused. Carter leaves this customer alone until you resume him." : "Carter is done with this deal.";
  });
}

/** Texts the Owner's own phone, so they can answer and see how Carter does. */
export async function testAction(f: FormData) {
  const { user } = await requireCommandCenter();
  await run(async () => {
    const m = await startPhoneTest(String(f.get("phone") ?? ""), user.name, user.id);
    if (m.status !== "sent") throw new Error(`Not sent: ${m.error ?? "something went wrong"}`);
    return "Carter texted your phone. Answer him like a customer would: he replies within a few minutes.";
  });
}

/** Runs his round now instead of waiting for the hourly one. */
export async function writeNowAction() {
  await requireCommandCenter();
  await run(async () => { const r = await carterTick(); return r.note ?? `Wrote ${r.drafted} ${r.drafted === 1 ? "text" : "texts"}, took over ${r.taken}, closed ${r.closed}, sent ${r.sent}.`; });
}
