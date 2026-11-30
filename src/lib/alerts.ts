/**
 * Team alerts for big moments (David 2026-11-29): when a customer approves a quote, the rep on the deal,
 * every Sales Manager, Admin and Owner get a phone/iPad notification (if they turned them on) and an email.
 */
import "server-only";
import { db } from "./db";
import { pushTo } from "./push";
import { emailReady, renderEmail, sendEmail, siteUrl } from "./email";

const MANAGER_ROLES = ["owner", "general_manager", "sales_manager"];

export async function alertQuoteApproved(quoteId: string, p: { total: number; signer: string; inPerson: boolean }) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { number: true, title: true, createdById: true,
    customer: { select: { displayName: true } }, opportunity: { select: { ownerId: true, owner: { select: { name: true } } } } } });
  if (!q) return;
  const repId = q.opportunity?.ownerId ?? q.createdById ?? null;
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, OR: [{ role: { key: { in: MANAGER_ROLES } } }, ...(repId ? [{ id: repId }] : [])] },
    select: { id: true, email: true, name: true } });
  if (!people.length) return;
  const money = p.total.toLocaleString("en-US", { style: "currency", currency: "USD" });
  const rep = q.opportunity?.owner?.name;
  const title = `🎉 Quote approved: ${q.customer.displayName}`;
  const body = `${p.signer} approved quote #${q.number} for ${money}${p.inPerson ? " in person" : ""}${rep ? ` · ${rep}` : ""}`;
  const url = `/quotes/${quoteId}`;
  await Promise.allSettled([
    pushTo(people.map((u) => u.id), () => ({ title, body, url, tag: `quote-approved-${quoteId}` })),
    ...(emailReady() ? people.map((u) => {
      const { html, text } = renderEmail({ greeting: `Hi ${u.name.split(/\s+/)[0]},`, signoff: "RyzeOS",
        paragraphs: [`${p.signer} just approved quote #${q.number}${q.title ? ` (${q.title})` : ""} for ${money}${p.inPerson ? ", in person" : " on their own device"}.`,
          ...(rep ? [`Rep: ${rep}.`] : []), "Next up: the deposit, financing if they chose it, and picking the install date."],
        button: { label: "Open the quote", url: `${siteUrl()}${url}` } });
      return sendEmail({ to: u.email, subject: `Quote approved: ${q.customer.displayName} · ${money}`, html, text });
    }) : []),
  ]);
}
