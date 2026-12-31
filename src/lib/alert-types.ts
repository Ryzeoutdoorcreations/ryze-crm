/**
 * Settings › Notifications (David 2026-12-10: "a notification area for each role that I can select what notifications
 * come through for that role"). Every 🔔/phone notification RyzeOS sends, and what each role gets of it.
 *
 * Each role picks one of these per notification:
 *  - "off"  nobody with the role gets it
 *  - "own"  only the ones about them (their quote, their appointment, their task…), which is how it worked before
 *  - "all"  everyone with the role gets every one
 * `mode` says which of those make sense for a notification:
 *  - personal: Off / On(own). It's written to the person ("You're assigned to…"), so "every one" makes no sense.
 *  - team:     Off / On(all). It goes to whole roles (approvals, online bookings…).
 *  - both:     Off / Only theirs / All (a quote approval goes to the rep on it plus the managers).
 * `roles` = roles that get every one out of the box. A role with no choice saved keeps the built-in behaviour.
 * Saved in setting "notifications.roles" as { [alert]: { [roleKey]: "off" | "own" | "all" } } (only changes are kept).
 * Client-safe: no server imports.
 */
export type AlertChoice = "off" | "own" | "all";
export type AlertMode = "personal" | "team" | "both";

export const ALERT_GROUPS = ["Approvals", "Quotes", "Leads & appointments", "Production", "Money", "Tasks & calendar", "Team"] as const;

export const ALERTS = [
  // Approvals
  { key: "approval_discount", group: "Approvals", label: "🙋 Discount over the limit needs approval", who: "Owner, Admins and Sales Managers (never the rep asking)", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "approval_incentive", group: "Approvals", label: "🙋 \"Sign today\" savings over the limit needs approval", who: "Owner, Admins and Sales Managers", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "approval_deposit", group: "Approvals", label: "🙋 Rep asks to skip the deposit", who: "Owner, Admins and Sales Managers", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "approval_decision", group: "Approvals", label: "✅ Your request was approved or declined", who: "The rep who asked", mode: "personal", roles: [] },
  // Quotes
  { key: "quote_viewed", group: "Quotes", label: "👀 Customer opened a quote", who: "The rep on the quote (managers too if turned on in Automations)", mode: "both", roles: [] },
  { key: "quote_approved", group: "Quotes", label: "🎉 Customer approved a quote", who: "The rep on the quote, plus Owner, Admins and Sales Managers", mode: "both", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "quote_changes", group: "Quotes", label: "✏️ Customer asked for changes on a quote", who: "The rep on the quote, plus Owner, Admins and Sales Managers", mode: "both", roles: ["owner", "general_manager", "sales_manager"] },
  // Leads & appointments
  { key: "lead_new", group: "Leads & appointments", label: "➕ New lead (HighLevel, Meta, Google, website form)", who: "Appointment Setters. If there are none, Office Staff. If there are none of those either, the Owner", mode: "team", roles: ["setter", "office", "owner"] },
  { key: "booking_online", group: "Leads & appointments", label: "📅 Customer booked online", who: "Setters, Office Staff, Owner, Admins and Sales Managers", mode: "team", roles: ["setter", "office", "owner", "general_manager", "sales_manager"] },
  { key: "booking_staff", group: "Leads & appointments", label: "📅 Someone on the team booked a sales appointment", who: "Owner and Admins (Events Manager too for events leads). Set in Automations › New booking alerts", mode: "team", roles: ["owner", "general_manager", "events_manager"] },
  { key: "appt_assigned", group: "Leads & appointments", label: "📅 Appointment assigned to you, or moved", who: "The rep assigned", mode: "personal", roles: [] },
  { key: "daily_brief", group: "Leads & appointments", label: "🌅 Daily brief: untouched leads, deals at risk, missing check-ins (7 AM)", who: "Owner, Admins and Sales Managers (time and on/off on the Daily brief screen)", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "appt_start", group: "Leads & appointments", label: "📍 \"At the house? Tap to start\" before your sales appointment", who: "The rep on the appointment", mode: "personal", roles: [] },
  { key: "appt_morning", group: "Leads & appointments", label: "☀️ Morning summary of your appointments", who: "Everyone with appointments that day", mode: "personal", roles: [] },
  { key: "appt_customer", group: "Leads & appointments", label: "📞 Customer rescheduled or asked for a new time", who: "The rep, plus Setters, Office Staff, Owner, Admins and Sales Managers", mode: "both", roles: ["setter", "office", "owner", "general_manager", "sales_manager"] },
  { key: "appt_checkin", group: "Leads & appointments", label: "📝 \"How did it go?\" after an appointment", who: "The rep who ran it", mode: "personal", roles: [] },
  { key: "checkin_missing", group: "Leads & appointments", label: "📝 Reps' missing debriefs from today (9 PM)", who: "Owner, Admins and Sales Managers", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "client_assigned", group: "Leads & appointments", label: "👤 New client assigned to you", who: "The rep", mode: "personal", roles: [] },
  // Production
  { key: "job_complete", group: "Production", label: "🏁 Crew marked a job complete", who: "The job's project manager (all Production Managers if none is set)", mode: "both", roles: [] },
  { key: "change_order", group: "Production", label: "📝 Change order signed", who: "The job's project manager, the rep and whoever made it", mode: "both", roles: [] },
  { key: "service_request", group: "Production", label: "🛠️ Customer asked for service in their portal", who: "Production Managers, Office Staff and the job's project manager", mode: "both", roles: ["production_manager", "office"] },
  { key: "pergola_new", group: "Production", label: "🏗️ New pergola install", who: "Pergola installers", mode: "team", roles: ["pergola_installer"] },
  { key: "pergola_assigned", group: "Production", label: "🏗️ Pergola install assigned to you", who: "The installer", mode: "personal", roles: [] },
  // Money
  { key: "card_declined", group: "Money", label: "⚠️ Serious card decline", who: "The customer's rep, plus Owner, Admins and Office Staff", mode: "both", roles: ["owner", "general_manager", "office"] },
  { key: "sub_invoice", group: "Money", label: "🧾 A sub sent an invoice for a job", who: "The job's project manager (all Production Managers if none is set)", mode: "both", roles: [] },
  { key: "sub_invoice_update", group: "Money", label: "🧾 Your invoice was approved, sent back or paid", who: "The sub", mode: "personal", roles: [] },
  { key: "true_up_ready", group: "Money", label: "💵 Month closed: rep true-ups are ready to finalize", who: "Owner, Admins and Production Managers", mode: "team", roles: ["owner", "general_manager", "production_manager"] },
  { key: "commission_paid", group: "Money", label: "💵 Your commission was paid", who: "The rep", mode: "personal", roles: [] },
  // Tasks & calendar
  { key: "task_assigned", group: "Tasks & calendar", label: "✅ Added to a task, or a task moved", who: "People on the task", mode: "personal", roles: [] },
  { key: "task_due", group: "Tasks & calendar", label: "⏰ Task or follow-up due", who: "People on the task", mode: "personal", roles: [] },
  { key: "calendar_event", group: "Tasks & calendar", label: "📅 Calendar events you're on (added, changed, cancelled, the night before)", who: "People picked on the event", mode: "personal", roles: [] },
  { key: "meeting", group: "Tasks & calendar", label: "📹 Video meetings (invited, changed, cancelled, starting soon, recap)", who: "People invited to the meeting", mode: "personal", roles: [] },
  { key: "events_team", group: "Tasks & calendar", label: "🎪 Events you're working (added, changed, cancelled, the night before)", who: "The event's team. They also get a text and an email", mode: "personal", roles: [] },
  // Team
  { key: "paperwork_signed", group: "Team", label: "📝 New hire signed their paperwork", who: "Owner and Admins", mode: "team", roles: ["owner", "general_manager"] },
  { key: "message_report", group: "Team", label: "🚩 Someone reported a chat message", who: "Owner, Admins and Sales Managers", mode: "team", roles: ["owner", "general_manager", "sales_manager"] },
  { key: "text_unanswered", group: "Team", label: "⏰ Customer text not answered yet", who: "Office Staff. If there are none, the Owner", mode: "team", roles: ["office", "owner"] },
  // Report a bug (David 2026-12-07, src/lib/bug-reports.ts)
  { key: "bug_report", group: "Team", label: "🐞 Someone reported a bug", who: "Owner and Admins", mode: "team", roles: ["owner", "general_manager"] },
  { key: "bug_update", group: "Team", label: "🐞 Bug fix ready to approve, or a bug needs a person", who: "Owner and Admins", mode: "team", roles: ["owner", "general_manager"] },
  { key: "bug_fixed", group: "Team", label: "🐞 Your bug report was fixed", who: "Whoever reported it", mode: "personal", roles: [] },
  { key: "social_failed", group: "Team", label: "📸 Instagram post didn't go out", who: "Whoever made the post", mode: "personal", roles: [] },
] as const satisfies readonly { key: string; group: (typeof ALERT_GROUPS)[number]; label: string; who: string; mode: AlertMode; roles: readonly string[] }[];

export type AlertKey = (typeof ALERTS)[number]["key"];
export type AlertRoleConfig = Partial<Record<AlertKey, Record<string, AlertChoice>>>;

const BY_KEY = new Map<string, (typeof ALERTS)[number]>(ALERTS.map((a) => [a.key, a]));
export const alertInfo = (key: AlertKey) => BY_KEY.get(key)!;

/** The choices that make sense for a notification. */
export function alertOptions(mode: AlertMode): { value: AlertChoice; label: string }[] {
  if (mode === "personal") return [{ value: "off", label: "Off" }, { value: "own", label: "On" }];
  if (mode === "team") return [{ value: "off", label: "Off" }, { value: "all", label: "On" }];
  return [{ value: "off", label: "Off" }, { value: "own", label: "Only theirs" }, { value: "all", label: "All" }];
}

/** What a role gets out of the box. */
export function defaultChoice(key: AlertKey, roleKey: string): AlertChoice {
  const a = alertInfo(key);
  if ((a.roles as readonly string[]).includes(roleKey)) return "all";
  return a.mode === "team" ? "off" : "own";
}

/** A role's current choice (saved, or the built-in one). */
export const choiceFor = (cfg: AlertRoleConfig, key: AlertKey, roleKey: string): AlertChoice => cfg[key]?.[roleKey] ?? defaultChoice(key, roleKey);

/** Cleans what's saved: known notifications and valid choices only, and nothing that matches the built-in choice. */
export function normalizeAlertRoles(v: unknown): AlertRoleConfig {
  const out: AlertRoleConfig = {};
  if (!v || typeof v !== "object") return out;
  for (const [key, roles] of Object.entries(v as Record<string, unknown>)) {
    const a = BY_KEY.get(key);
    if (!a || !roles || typeof roles !== "object") continue;
    const allowed = alertOptions(a.mode).map((o) => o.value);
    const keep: Record<string, AlertChoice> = {};
    for (const [role, c] of Object.entries(roles as Record<string, unknown>)) {
      if (typeof c === "string" && (allowed as string[]).includes(c) && c !== defaultChoice(a.key, role)) keep[role] = c as AlertChoice;
    }
    if (Object.keys(keep).length) out[a.key] = keep;
  }
  return out;
}
