"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { runAutomations } from "@/lib/automations";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, ok = false) => redirect(`/settings/automations?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function addRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const fromStageId = str(f, "fromStageId"), toStageId = str(f, "toStageId");
  const amount = Number(str(f, "amount")), unit = str(f, "unit") === "days" ? 24 : 1;
  const hours = Math.round(amount * unit);
  if (!fromStageId || !toStageId) back("Pick both stages.");
  if (fromStageId === toStageId) back("Pick a different stage to move to.");
  if (!(hours >= 1 && hours <= 24 * 365)) back("Enter how long to wait (at least 1 hour).");
  const stages = await db.pipelineStage.findMany({ where: { id: { in: [fromStageId, toStageId] }, pipeline: "SALES" } });
  if (stages.length !== 2) back("Pick sales stages.");
  const name = str(f, "name") || `${stages.find((s) => s.id === fromStageId)!.name}, no activity for ${amount} ${unit === 24 ? "days" : "hours"} → ${stages.find((s) => s.id === toStageId)!.name}`;
  const rule = await db.automationRule.create({ data: { name, fromStageId, toStageId, hours } });
  await audit(user.id, "automation", rule.id, "create", { fromStageId, toStageId, hours });
  revalidatePath("/settings/automations");
  back("Automation added. It runs every hour.", true);
}

export async function updateRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const id = str(f, "ruleId"), op = str(f, "op");
  if (op === "delete") await db.automationRule.delete({ where: { id } });
  else if (op === "pause" || op === "resume") await db.automationRule.update({ where: { id }, data: { active: op === "resume" } });
  else return;
  await audit(user.id, "automation", id, op);
  revalidatePath("/settings/automations");
  back(op === "delete" ? "Automation deleted." : op === "pause" ? "Automation paused." : "Automation turned back on.", true);
}

export async function runNow() {
  const { user } = await requireAccess("automations", "edit");
  const res = await runAutomations(user.id);
  const moved = res.reduce((s, r) => s + r.moved, 0);
  revalidatePath("/settings/automations"); revalidatePath("/pipeline");
  back(moved ? `Moved ${moved} deal${moved === 1 ? "" : "s"}.` : "Ran. No deals needed moving.", true);
}

/** "Sold with" rules: a sold project with these products starts in a chosen production stage (src/lib/order-ahead.ts). */
export async function addSoldWithRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { soldWithRules, saveSoldWithRules } = await import("@/lib/order-ahead");
  const { galleryStyles } = await import("@/lib/gallery");
  const known = new Set((await galleryStyles()).map((s) => s.key));
  const styles = f.getAll("styles").map(String).filter((k) => known.has(k));
  const stageKey = str(f, "stageKey");
  if (!styles.length) back("Tick at least one product.");
  if (!(await db.pipelineStage.findFirst({ where: { pipeline: "PRODUCTION", key: stageKey } }))) back("Pick a production stage.");
  const rules = await soldWithRules();
  const id = `r${Date.now().toString(36)}`;
  await saveSoldWithRules([...rules, { id, active: true, styles, stageKey }], user.id);
  await audit(user.id, "automation", id, "create_sold_with", { styles, stageKey });
  revalidatePath("/settings/automations");
  back("Automation added. It runs each time a deal is won.", true);
}

export async function updateSoldWithRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { soldWithRules, saveSoldWithRules } = await import("@/lib/order-ahead");
  const id = str(f, "ruleId"), op = str(f, "op");
  const rules = await soldWithRules();
  if (!rules.some((r) => r.id === id)) back("That automation is gone.");
  const next = op === "delete" ? rules.filter((r) => r.id !== id)
    : rules.map((r) => (r.id === id ? { ...r, active: op === "resume" } : r));
  await saveSoldWithRules(next, user.id);
  await audit(user.id, "automation", id, `${op}_sold_with`);
  revalidatePath("/settings/automations");
  back(op === "delete" ? "Automation deleted." : op === "pause" ? "Automation paused." : "Automation turned back on.", true);
}

/** Day-before appointment confirmations (src/lib/appointment-confirm.ts): on/off, times, which appointments. */
export async function saveConfirmations(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { saveConfirmConfig } = await import("@/lib/appointment-confirm");
  const types = f.getAll("types").map(String);
  if (f.get("enabled") === "on" && !types.length) back("Tick at least one kind of appointment, or turn confirmations off.");
  const c = await saveConfirmConfig({ enabled: f.get("enabled") === "on", sendAt: str(f, "sendAt"), answerBy: str(f, "answerBy"), resendAt: str(f, "resendAt"),
    arrivalWindow: Number(str(f, "arrivalWindow") || 60), types, onPick: str(f, "onPick") === "office" ? "office" : "move" }, user.id);
  // The texts are edited right here too, next to their times (David 2026-12-08).
  if (f.has("text.appt_confirm")) {
    const { saveMessageTexts } = await import("@/lib/customer-messages");
    const t = (k: string) => String(f.get(`text.${k}`) ?? "").replace(/\r\n/g, "\n").slice(0, 2000);
    await saveMessageTexts({ appointment_booked: t("appointment_booked"), appt_confirm: t("appt_confirm"), appt_confirm_again: t("appt_confirm_again") }, user.id);
  }
  revalidatePath("/settings/automations");
  redirect(`/settings/automations?ok=${encodeURIComponent(c.enabled ? "Appointment confirmations saved." : "Appointment confirmations turned off.")}#confirmations`);
}

/** Sends what's due right now (the same check that runs every 15 minutes). */
export async function runConfirmationsNow() {
  await requireAccess("automations", "edit");
  const { sweepConfirmations } = await import("@/lib/appointment-confirm");
  const n = await sweepConfirmations();
  revalidatePath("/settings/automations");
  redirect(`/settings/automations?ok=${encodeURIComponent(n ? `Sent ${n} confirmation message${n === 1 ? "" : "s"}.` : "Checked. Nothing is due right now.")}#confirmations`);
}

/** Reps' appointment alerts (src/lib/rep-alerts.ts): on assign, on move, and the morning summary. */
export async function saveRepAlerts(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { saveRepAlertConfig } = await import("@/lib/rep-alerts");
  await saveRepAlertConfig({ onAssign: f.get("onAssign") === "on", onMove: f.get("onMove") === "on", morning: f.get("morning") === "on", morningAt: str(f, "morningAt"), startAlert: f.get("startAlert") === "on" }, user.id);
  revalidatePath("/settings/automations");
  redirect(`/settings/automations?ok=${encodeURIComponent("Rep appointment alerts saved.")}#rep-alerts`);
}

/** Sends today's morning summary to just the person tapping it. */
export async function testRepAlert() {
  const { user } = await requireAccess("automations", "edit");
  const { sendTestMorningAlert } = await import("@/lib/rep-alerts");
  const n = await sendTestMorningAlert(user.id);
  redirect(`/settings/automations?ok=${encodeURIComponent(`Test sent to your phone and 🔔${n ? ` with your ${n} appointment${n === 1 ? "" : "s"} today` : ""}. If nothing shows on your phone, open Messages and tap Turn on notifications.`)}#rep-alerts`);
}

/** Team quote alerts (src/lib/alerts.ts): client viewed, approved, asked for changes. */
export async function saveQuoteAlerts(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { saveQuoteAlertConfig } = await import("@/lib/alerts");
  const on = (k: string) => f.get(k) === "on";
  await saveQuoteAlertConfig({ onView: on("onView"), viewAgain: on("viewAgain"), viewManagers: on("viewManagers"), onApprove: on("onApprove"), approveEmail: on("approveEmail"), onChanges: on("onChanges") }, user.id);
  revalidatePath("/settings/automations");
  redirect(`/settings/automations?ok=${encodeURIComponent("Quote alerts saved.")}#quote-alerts`);
}

/** A sample "quote opened" alert to just the person tapping it. */
export async function testQuoteAlert() {
  const { user } = await requireAccess("automations", "edit");
  const { sendTestQuoteAlert } = await import("@/lib/alerts");
  await sendTestQuoteAlert(user.id);
  redirect(`/settings/automations?ok=${encodeURIComponent("Test sent to your phone and 🔔. If nothing shows on your phone, open Messages and tap Turn on notifications.")}#quote-alerts`);
}

export async function saveBookingAlerts(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const { saveBookingAlertConfig } = await import("@/lib/booking-alerts");
  const list = (k: string) => f.getAll(k).map(String).filter(Boolean);
  await saveBookingAlertConfig({ on: f.get("on") === "on", roles: list("roles"), onEvent: f.get("onEvent") === "on", eventRoles: list("eventRoles"), eventPeople: list("eventPeople") }, user.id);
  revalidatePath("/settings/automations");
  redirect(`/settings/automations?ok=${encodeURIComponent("Booking alerts saved.")}#booking-alerts`);
}

/** A sample "new appointment booked" alert to just the person tapping it. */
export async function testBookingAlert() {
  const { user } = await requireAccess("automations", "edit");
  const { sendTestBookingAlert } = await import("@/lib/booking-alerts");
  await sendTestBookingAlert(user.id);
  redirect(`/settings/automations?ok=${encodeURIComponent("Test sent to your phone and 🔔. If nothing shows on your phone, open Messages and tap Turn on notifications.")}#booking-alerts`);
}
