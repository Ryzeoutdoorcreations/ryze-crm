/**
 * Team alerts for big moments (David 2026-11-29): when a customer approves a quote or asks for changes,
 * the rep on the deal plus every Sales Manager, Admin and Owner get it in their 🔔 inbox, a phone/iPad notification (if they turned them on) and an email.
 * Since 2026-12-08 the rep also gets a 👀 alert when the customer opens the quote, and every alert has a switch in
 * Settings › Automations › Quote alerts for the team.
 */
import "server-only";
import { db } from "./db";
import { notify, routeAlert } from "./notifications";
import type { AlertKey } from "./alert-types";
import { emailReady, renderEmail, sendEmail, siteUrl } from "./email";
import { audit } from "./audit";
import { TZ, todayAz, azAt } from "./events";

const MANAGER_ROLES = ["owner", "general_manager", "sales_manager"];
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/**
 * Settings › Automations › "Quote alerts for the team" (David 2026-12-08), setting quotes.teamAlerts.
 * All on by default except sending views to managers (views are the rep's business; approvals go to everyone).
 */
const KEY = "quotes.teamAlerts";
export type QuoteAlertConfig = {
  /** First time the customer opens the quote link */
  onView: boolean;
  /** They come back to it on a later day (at most one alert a day per quote) */
  viewAgain: boolean;
  /** Views also go to Owner/Admin/Sales Manager, not just the rep */
  viewManagers: boolean;
  /** Customer approves (signs) the quote */
  onApprove: boolean;
  /** Approvals also go by email */
  approveEmail: boolean;
  /** Customer asks for changes */
  onChanges: boolean;
};
export const DEFAULT_QUOTE_ALERTS: QuoteAlertConfig = { onView: true, viewAgain: true, viewManagers: false, onApprove: true, approveEmail: true, onChanges: true };

export function normalizeQuoteAlerts(v: Partial<QuoteAlertConfig> | null | undefined): QuoteAlertConfig {
  const c = { ...DEFAULT_QUOTE_ALERTS, ...(v ?? {}) };
  return { onView: c.onView !== false, viewAgain: c.viewAgain !== false, viewManagers: c.viewManagers === true,
    onApprove: c.onApprove !== false, approveEmail: c.approveEmail !== false, onChanges: c.onChanges !== false };
}
export async function quoteAlertConfig() {
  return normalizeQuoteAlerts((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<QuoteAlertConfig> | undefined);
}
export async function saveQuoteAlertConfig(c: Partial<QuoteAlertConfig>, userId: string) {
  const value = normalizeQuoteAlerts(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

/**
 * Link previews (iMessage, Facebook, Slack…) and email link scanners open the quote link without a person looking at it.
 * Those don't count as the customer viewing it.
 */
const BOT_UA = /bot\b|bot\/|crawler|spider|preview|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|discordbot|skypeuripreview|embedly|pinterest|vkshare|safelinks|barracuda|proofpoint|mimecast|headless|curl|wget|python|go-http|node-fetch|axios|okhttp|java\//i;
export const isBotAgent = (ua: string | null | undefined) => !ua || BOT_UA.test(ua);

async function quoteAudience(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { number: true, title: true, createdById: true,
    customer: { select: { displayName: true, isTest: true } }, opportunity: { select: { ownerId: true, owner: { select: { name: true } } } } } });
  // Training practice customers never alert anyone.
  if (!q || q.customer.isTest) return null;
  const repId = q.opportunity?.ownerId ?? q.createdById ?? null;
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, OR: [{ role: { key: { in: MANAGER_ROLES } } }, ...(repId ? [{ id: repId }] : [])] },
    select: { id: true, email: true, name: true } });
  return { q, people, repId, rep: q.opportunity?.owner?.name ?? null };
}

/** Bell + push (and email) to the people Settings › Notifications leaves after applying each role's choice. */
async function send(audience: { id: string; email: string; name: string }[], alert: AlertKey, repId: string | null, a: { title: string; body: string; url: string; tag: string; subject: string; paragraphs: string[]; button: string }, email = true) {
  const ids = await routeAlert(alert, audience.map((u) => u.id), { own: [repId] }).catch((e) => { console.error("alert routing failed", e); return audience.map((u) => u.id); });
  const extra = ids.filter((id) => !audience.some((u) => u.id === id));
  const people = [...audience.filter((u) => ids.includes(u.id)), ...(extra.length ? await db.user.findMany({ where: { id: { in: extra } }, select: { id: true, email: true, name: true } }) : [])];
  if (!people.length) return;
  await Promise.allSettled([
    notify(people.map((u) => u.id), "quote", { title: a.title, body: a.body, url: a.url, tag: a.tag }),
    ...(email && (await emailReady()) ? people.map((u) => {
      const { html, text } = renderEmail({ greeting: `Hi ${u.name.split(/\s+/)[0]},`, signoff: "RyzeOS", paragraphs: a.paragraphs, button: { label: a.button, url: `${siteUrl()}${a.url}` } });
      return sendEmail({ to: u.email, subject: a.subject, html, text });
    }) : []),
  ]);
}

export async function alertQuoteApproved(quoteId: string, p: { total: number; signer: string; inPerson: boolean }) {
  const cfg = await quoteAlertConfig();
  if (!cfg.onApprove) return;
  const r = await quoteAudience(quoteId);
  if (!r) return;
  const { q, people, rep, repId } = r;
  const money = usd(p.total);
  await send(people, "quote_approved", repId, {
    title: `🎉 Quote approved: ${q.customer.displayName}`,
    body: `${p.signer} approved quote #${q.number} for ${money}${p.inPerson ? " in person" : ""}${rep ? ` · ${rep}` : ""}`,
    url: `/quotes/${quoteId}`, tag: `quote-approved-${quoteId}`,
    subject: `Quote approved: ${q.customer.displayName} · ${money}`, button: "Open the quote",
    paragraphs: [`${p.signer} just approved quote #${q.number}${q.title ? ` (${q.title})` : ""} for ${money}${p.inPerson ? ", in person" : " on their own device"}.`,
      ...(rep ? [`Rep: ${rep}.`] : []), "Next up: the deposit, financing if they chose it, and picking the install date."],
  }, cfg.approveEmail);
}

export async function alertChangesRequested(quoteId: string, p: { name: string; message: string }) {
  if (!(await quoteAlertConfig()).onChanges) return;
  const r = await quoteAudience(quoteId);
  if (!r) return;
  const { q, people, rep, repId } = r;
  const who = p.name || q.customer.displayName;
  const short = p.message.length > 140 ? `${p.message.slice(0, 137)}…` : p.message;
  await send(people, "quote_changes", repId, {
    title: `✏️ Changes requested: ${q.customer.displayName}`,
    body: `${who} on quote #${q.number}: "${short}"${rep ? ` · ${rep}` : ""}`,
    url: `/quotes/${quoteId}`, tag: `quote-changes-${quoteId}`,
    subject: `Changes requested: ${q.customer.displayName} · quote #${q.number}`, button: "Open the quote",
    paragraphs: [`${who} asked for changes on quote #${q.number}${q.title ? ` (${q.title})` : ""}:`, `"${p.message}"`,
      ...(rep ? [`Rep: ${rep}.`] : []), "Update the quote and send it again when it's ready."],
  });
}

const VIEW_SKIP = ["draft", "approved", "converted", "archived", "lost"];
const clock = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/**
 * 👀 The customer opened their quote (David 2026-12-08). The first open alerts the rep; coming back on a later day
 * alerts again, at most once a day per quote, so refreshing or reopening it doesn't keep pinging anyone.
 * Not for drafts or quotes already approved/closed. The caller skips staff, Present mode and link-preview bots.
 * The day is claimed on the quote row first (viewAlertedAt), so two opens at once only alert once. Never throws.
 */
export async function alertQuoteViewed(quoteId: string, firstView: boolean, now = new Date()) {
  try {
    const cfg = await quoteAlertConfig();
    if (!cfg.onView) return false;
    if (!firstView && !cfg.viewAgain) return false;
    const startOfDay = azAt(todayAz(now), "00:00");
    const claimed = await db.quote.updateMany({ where: { id: quoteId, status: { notIn: VIEW_SKIP }, OR: [{ viewAlertedAt: null }, { viewAlertedAt: { lt: startOfDay } }] },
      data: { viewAlertedAt: now } });
    if (!claimed.count) return false;
    const q = await db.quote.findUnique({ where: { id: quoteId }, select: { number: true, title: true, total: true, createdById: true, sentAt: true,
      customer: { select: { displayName: true, isTest: true } }, opportunity: { select: { ownerId: true, owner: { select: { name: true } } } } } });
    if (!q || q.customer.isTest) return false;
    const repId = q.opportunity?.ownerId ?? q.createdById ?? null;
    const sendManagers = cfg.viewManagers || !repId;
    const people = await db.user.findMany({ where: { active: true, deletedAt: null,
      OR: [...(repId ? [{ id: repId }] : []), ...(sendManagers ? [{ role: { key: { in: MANAGER_ROLES } } }] : [])] }, select: { id: true } });
    const rep = cfg.viewManagers && q.opportunity?.owner?.name ? ` · ${q.opportunity.owner.name}` : "";
    const total = Number(q.total) > 0 ? ` (${usd(Number(q.total))})` : "";
    await notify(people.map((u) => u.id), "quote", {
      title: firstView ? `👀 Quote opened: ${q.customer.displayName}` : `👀 Looking again: ${q.customer.displayName}`,
      body: firstView ? `${q.customer.displayName} just opened quote #${q.number}${total} at ${clock(now)}.${rep} Good time to follow up.`
        : `${q.customer.displayName} opened quote #${q.number}${total} again at ${clock(now)}.${rep} They're thinking about it, give them a call.`,
      url: `/quotes/${quoteId}`, tag: `quote-viewed-${quoteId}`,
    }, { alert: "quote_viewed", own: [repId] });
    return true;
  } catch (e) { console.error("quote viewed alert failed", e); return false; }
}

/** Settings › Automations › Send me a test: a sample "quote opened" alert to just the person tapping it. */
export async function sendTestQuoteAlert(userId: string) {
  await notify([userId], "quote", { title: "👀 Quote opened: Sample Customer", body: `Sample Customer just opened quote #1001 ($12,500.00) at ${clock(new Date())}. Good time to follow up. (This is a test.)`,
    url: "/settings/automations#quote-alerts", tag: "quote-alert-test" });
}
