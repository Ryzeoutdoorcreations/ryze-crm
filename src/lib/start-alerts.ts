/**
 * "At Smith's? Tap to start" (David 2026-12-20). Reps were skipping ▶ Start appointment and going straight into the sale,
 * so shortly before each sales appointment the rep gets a phone alert. It stays on the lock screen; tapping it when they pull
 * up opens the Start screen (/start/<id>), which saves the time and where the phone is.
 * Checked every 15 minutes (netlify/functions/appointment-confirmations.mts). An appointment starting in the next 25 minutes
 * that isn't started gets it once (Appointment.startAlertAt), so it lands about 10 to 25 minutes before the booked time.
 * Switch: Settings › Automations › Appointment alerts for reps.
 */
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { repAlertConfig } from "./rep-alerts";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** Alert appointments starting within this many minutes (more than the 15-minute check, so none are missed). */
export const START_ALERT_AHEAD_MIN = 25;

export function startAlertMessage(a: { id: string; startAt: Date; customer: { displayName: string }; address: string }) {
  return {
    title: `📍 At ${a.customer.displayName}'s? Tap to start`,
    body: `Booked for ${time(a.startAt)}${a.address ? ` at ${a.address}` : ""}. Tap this when you pull up so you're marked on time.`,
    url: `/start/${a.id}?from=alert`, tag: `start-${a.id}`,
  };
}

export async function sweepStartAlerts(now = new Date()) {
  if (!(await repAlertConfig()).startAlert) return 0;
  const due = await db.appointment.findMany({
    where: { type: "sales", status: { in: ["scheduled", "confirmed"] }, startedAt: null, startAlertAt: null, assignedToId: { not: null },
      customer: { isTest: false }, startAt: { gt: now, lte: new Date(now.getTime() + START_ALERT_AHEAD_MIN * 60_000) } },
    select: { id: true, startAt: true, assignedToId: true, customer: { select: { displayName: true, billingStreet1: true, billingCity: true } },
      opportunity: { select: { property: { select: { street1: true, city: true } } } } } });
  let sent = 0;
  for (const a of due) {
    // Claim it first so two runs at once can't both send.
    const claimed = await db.appointment.updateMany({ where: { id: a.id, startAlertAt: null }, data: { startAlertAt: now } });
    if (!claimed.count) continue;
    const p = a.opportunity?.property;
    const address = (p?.street1 ? [p.street1, p.city] : [a.customer.billingStreet1, a.customer.billingCity]).filter(Boolean).join(", ");
    await notify([a.assignedToId!], "appointment", startAlertMessage({ ...a, address }), { alert: "appt_start" })
      .then(() => sent++, (e) => console.error("start alert failed", e));
  }
  return sent;
}
