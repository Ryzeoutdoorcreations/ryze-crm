/**
 * Project updates to the customer, by text (HighLevel) and email (Resend):
 *  - scheduled: "Your install starts <day> at <time>" once the job's first crew visit is booked (again if that date changes)
 *  - complete:  "Your project is complete" once the walkthrough is ticked or the customer signs off
 *  - service:   "Your service visit is scheduled for <day>" on a service call's job (instead of the two above)
 * Settings > Project checklist picks the mode: they go out on their own (auto, David's pick and the default), the PM presses Send (manual), or off.
 */
import { db } from "./db";
import { audit } from "./audit";
import { textingReady } from "./texting";
import { sendCustomerText } from "./customer-texts";
import { companyLine, emailReady, renderEmail, sendEmail } from "./email";
import { portalFooterLink } from "./portal";
import { activeSteps } from "./projects";

export const UPDATE_KINDS = { scheduled: "Install scheduled", complete: "Project complete", service: "Service visit scheduled" } as const;
export type UpdateKind = keyof typeof UPDATE_KINDS;
export type UpdateMode = "manual" | "auto" | "off";
export const UPDATE_MODES: Record<UpdateMode, string> = { manual: "The PM presses Send", auto: "Send automatically", off: "Off" };

export const DEFAULT_TEMPLATES: Record<UpdateKind, string> = {
  scheduled: "Hi {first}, this is Ryze Outdoor Creations. Your install is scheduled to start {day} at {time}. Your crew will text if anything changes. Reply here with any questions!",
  complete: "Hi {first}, your Ryze Outdoor Creations project is complete! Thank you for choosing us. We'd love to hear how it turned out, and reply here if anything needs attention.",
  service: "Hi {first}, this is Ryze Outdoor Creations. Your service visit is scheduled for {day} at {time}. Reply here with any questions!",
};
const KEY = "projects.customerUpdates";
const TZ = "America/Phoenix";

export async function updateSettings(): Promise<{ mode: UpdateMode; templates: Record<UpdateKind, string> }> {
  const v = (await db.setting.findUnique({ where: { key: KEY } }))?.value as { mode?: UpdateMode; templates?: Partial<Record<UpdateKind, string>> } | undefined;
  return { mode: v?.mode && v.mode in UPDATE_MODES ? v.mode : "auto", templates: { ...DEFAULT_TEMPLATES, ...(v?.templates ?? {}) } };
}
export async function saveUpdateSettings(mode: UpdateMode, templates: Record<UpdateKind, string>) {
  const value = { mode, templates };
  await db.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

type Pending = { kind: UpdateKind; ref: string; body: string };

/** Updates this job is ready to send that haven't gone out yet. */
export async function pendingUpdates(jobId: string): Promise<Pending[]> {
  const { mode, templates } = await updateSettings();
  if (mode === "off") return [];
  const [job, sent, walk] = await Promise.all([
    db.job.findUniqueOrThrow({ where: { id: jobId }, select: { stage: { select: { key: true } }, customer: { select: { firstName: true, displayName: true } },
      visits: { where: { startAt: { not: null } }, orderBy: { startAt: "asc" }, take: 1, select: { startAt: true, allDay: true } },
      signOffs: { select: { id: true }, take: 1 }, serviceCall: { select: { id: true } } } }),
    db.jobCustomerUpdate.findMany({ where: { jobId }, orderBy: { sentAt: "desc" }, select: { kind: true, ref: true } }),
    activeSteps().then((s) => s.find((x) => x.kind === "photos")),
  ]);
  if (job.stage && ["cancelled", "closed_out"].includes(job.stage.key)) return [];
  const first = job.customer.firstName?.trim() || job.customer.displayName.split(/\s+/)[0];
  const out: Pending[] = [];
  const service = !!job.serviceCall;
  // A service call's next visit (not its first: a call can need a second trip).
  const v = service ? (await db.visit.findFirst({ where: { jobId, startAt: { gt: new Date() }, completedAt: null }, orderBy: { startAt: "asc" }, select: { startAt: true, allDay: true } })) : job.visits[0];
  if (service && v?.startAt) {
    const ref = v.startAt.toISOString();
    // Compared to the last one sent, so moving a visit and then moving it back still tells the customer.
    if (sent.find((x) => x.kind === "service")?.ref !== ref) out.push({ kind: "service", ref, body: fill(templates.service, { first,
      day: v.startAt.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }),
      time: v.allDay ? "the start of the day" : v.startAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) }) });
    return out;
  }
  if (service) return out;
  if (v?.startAt && v.startAt > new Date()) {
    const ref = v.startAt.toISOString();
    const already = sent.some((x) => x.kind === "complete") || sent.some((x) => x.kind === "scheduled" && x.ref === ref);
    if (!already) out.push({ kind: "scheduled", ref, body: fill(templates.scheduled, { first,
      day: v.startAt.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }),
      time: v.allDay ? "the start of the day" : v.startAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) }) });
  }
  const walked = job.signOffs.length > 0 || (walk ? !!(await db.jobChecklistItem.findUnique({ where: { jobId_stepId: { jobId, stepId: walk.id } } })) : false);
  if (walked && !sent.some((x) => x.kind === "complete")) out.push({ kind: "complete", ref: "complete", body: fill(templates.complete, { first }) });
  return out;
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

/** Sends one update by text and email (whichever the customer has and Ryze has connected). Never throws. */
export async function sendUpdate(jobId: string, kind: UpdateKind, body: string, userId: string | null, ref?: string) {
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { customerId: true, customer: { select: { phone: true, email: true, displayName: true, firstName: true, textOptOut: true, isTest: true } } } });
  const c = job.customer;
  if (c.isTest) return { error: "This is a practice customer, so nothing was sent." };
  const done: string[] = [], failed: string[] = [];
  // Through the customer's text thread, so it shows on their Texts tab and a STOP is honored.
  if (c.phone && !c.textOptOut && (await textingReady())) {
    try { await sendCustomerText(job.customerId, body, userId); done.push("text"); } catch (e) { failed.push(`text failed (${(e as Error).message})`); }
  } else failed.push(!c.phone ? "no phone number" : c.textOptOut ? "texted STOP" : "texting isn't connected");
  if (c.email && (await emailReady())) {
    const first = c.firstName?.trim() || c.displayName.split(/\s+/)[0];
    // The email repeats the text without its own greeting.
    const paragraphs = body.replace(new RegExp(`^Hi ${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},\\s*`), "").split(/\n+/).filter(Boolean);
    const { html, text } = renderEmail({ greeting: `Hi ${first},`, paragraphs, footer: await companyLine(), portal: await portalFooterLink(job.customerId) });
    try { await sendEmail({ to: c.email, subject: kind === "scheduled" ? "Your Ryze install is scheduled" : kind === "service" ? "Your Ryze service visit is scheduled" : "Your Ryze project is complete", html, text }); done.push("email"); }
    catch (e) { failed.push(`email failed (${(e as Error).message.replace(/^Email: /, "")})`); }
  } else failed.push(c.email ? "email isn't connected" : "no email address");
  if (!done.length) return { error: `Nothing was sent: ${failed.join(", ")}.` };
  const pending = ref ?? (await pendingUpdates(jobId)).find((p) => p.kind === kind)?.ref ?? null;
  await db.jobCustomerUpdate.create({ data: { jobId, kind, ref: pending, body, channels: done.join(" + "), sentById: userId } });
  await db.activity.create({ data: { type: done.includes("text") ? "text" : "email", jobId, customerId: job.customerId, userId,
    body: `${UPDATE_KINDS[kind]} update sent by ${done.join(" and ")}: ${body}` } });
  await audit(userId, "job", jobId, "customer_update", { kind, channels: done });
  return { sent: done, skipped: failed };
}

/** In "auto" mode, sends whatever is ready. Called after a visit is booked or moved, a checklist tick, or a sign-off. */
export async function autoSendUpdates(jobId: string, userId: string | null) {
  try {
    if ((await updateSettings()).mode !== "auto") return;
    for (const p of await pendingUpdates(jobId)) await sendUpdate(jobId, p.kind, p.body, userId, p.ref);
  } catch (e) { console.error("customer update", e); }
}
