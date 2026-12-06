/**
 * Team alerts for big moments (David 2026-11-29): when a customer approves a quote or asks for changes,
 * the rep on the deal plus every Sales Manager, Admin and Owner get it in their 🔔 inbox, a phone/iPad notification (if they turned them on) and an email.
 */
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { emailReady, renderEmail, sendEmail, siteUrl } from "./email";

const MANAGER_ROLES = ["owner", "general_manager", "sales_manager"];
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

async function quoteAudience(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { number: true, title: true, createdById: true,
    customer: { select: { displayName: true, isTest: true } }, opportunity: { select: { ownerId: true, owner: { select: { name: true } } } } } });
  // Training practice customers never alert anyone.
  if (!q || q.customer.isTest) return null;
  const repId = q.opportunity?.ownerId ?? q.createdById ?? null;
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, OR: [{ role: { key: { in: MANAGER_ROLES } } }, ...(repId ? [{ id: repId }] : [])] },
    select: { id: true, email: true, name: true } });
  return { q, people, rep: q.opportunity?.owner?.name ?? null };
}

async function send(people: { id: string; email: string; name: string }[], a: { title: string; body: string; url: string; tag: string; subject: string; paragraphs: string[]; button: string }) {
  await Promise.allSettled([
    notify(people.map((u) => u.id), "quote", { title: a.title, body: a.body, url: a.url, tag: a.tag }),
    ...((await emailReady()) ? people.map((u) => {
      const { html, text } = renderEmail({ greeting: `Hi ${u.name.split(/\s+/)[0]},`, signoff: "RyzeOS", paragraphs: a.paragraphs, button: { label: a.button, url: `${siteUrl()}${a.url}` } });
      return sendEmail({ to: u.email, subject: a.subject, html, text });
    }) : []),
  ]);
}

export async function alertQuoteApproved(quoteId: string, p: { total: number; signer: string; inPerson: boolean }) {
  const r = await quoteAudience(quoteId);
  if (!r?.people.length) return;
  const { q, people, rep } = r;
  const money = usd(p.total);
  await send(people, {
    title: `🎉 Quote approved: ${q.customer.displayName}`,
    body: `${p.signer} approved quote #${q.number} for ${money}${p.inPerson ? " in person" : ""}${rep ? ` · ${rep}` : ""}`,
    url: `/quotes/${quoteId}`, tag: `quote-approved-${quoteId}`,
    subject: `Quote approved: ${q.customer.displayName} · ${money}`, button: "Open the quote",
    paragraphs: [`${p.signer} just approved quote #${q.number}${q.title ? ` (${q.title})` : ""} for ${money}${p.inPerson ? ", in person" : " on their own device"}.`,
      ...(rep ? [`Rep: ${rep}.`] : []), "Next up: the deposit, financing if they chose it, and picking the install date."],
  });
}

export async function alertChangesRequested(quoteId: string, p: { name: string; message: string }) {
  const r = await quoteAudience(quoteId);
  if (!r?.people.length) return;
  const { q, people, rep } = r;
  const who = p.name || q.customer.displayName;
  const short = p.message.length > 140 ? `${p.message.slice(0, 137)}…` : p.message;
  await send(people, {
    title: `✏️ Changes requested: ${q.customer.displayName}`,
    body: `${who} on quote #${q.number}: "${short}"${rep ? ` · ${rep}` : ""}`,
    url: `/quotes/${quoteId}`, tag: `quote-changes-${quoteId}`,
    subject: `Changes requested: ${q.customer.displayName} · quote #${q.number}`, button: "Open the quote",
    paragraphs: [`${who} asked for changes on quote #${q.number}${q.title ? ` (${q.title})` : ""}:`, `"${p.message}"`,
      ...(rep ? [`Rep: ${rep}.`] : []), "Update the quote and send it again when it's ready."],
  });
}
