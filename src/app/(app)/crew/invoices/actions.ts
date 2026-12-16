"use server";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { usd } from "@/lib/format";
import { cleanExtras, invoiceDraft, invoiceReviewers } from "@/lib/sub-invoices";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A sub sends (or re-sends after a send-back) their invoice for a job. */
export async function submitSubInvoiceAction(input: { jobId: string; refNumber?: string; note?: string; extras: unknown }): Promise<{ ok?: string; error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  try {
    const d = await invoiceDraft(s, String(input.jobId));
    if ("error" in d) return { error: d.error };
    if (!d.supported) return { error: "This job can't be invoiced in the app. Send your invoice to the office." };
    if (d.status === "not_ready") return { error: "Finish the job first (tap Job complete on My jobs), then send your invoice." };
    if (d.status === "approved" || d.status === "paid") return { error: "This invoice was already approved." };
    if (d.status === "submitted") return { error: "You already sent this invoice. The office will review it." };
    const extras = await cleanExtras(d.job.id, input.extras);
    const extraTotal = r2(extras.reduce((t, e) => t + e.amount, 0));
    const total = r2(d.lineTotal + extraTotal);
    if (!(total > 0)) return { error: "Your invoice is $0. Add the work you did under Extras." };
    const data = { status: "submitted", refNumber: String(input.refNumber ?? "").trim().slice(0, 40) || null, note: String(input.note ?? "").trim().slice(0, 1000) || null,
      lines: d.lines as unknown as Prisma.InputJsonValue, extras: extras as unknown as Prisma.InputJsonValue, lineTotal: d.lineTotal, extraTotal, total,
      submittedById: s.user.id, submittedAt: new Date(), reviewNote: null, reviewedAt: null, reviewedById: null };
    const inv = await db.subInvoice.upsert({ where: { jobId_crewMemberId: { jobId: d.job.id, crewMemberId: d.crew.id } },
      create: { jobId: d.job.id, crewMemberId: d.crew.id, ...data }, update: data });
    await audit(s.user.id, "job", d.job.id, d.invoice ? "sub_invoice_resend" : "sub_invoice_send", { id: inv.id, crew: d.crew.name, total });
    await db.activity.create({ data: { type: "job_note", jobId: d.job.id, customerId: d.job.customerId, userId: s.user.id,
      body: `🧾 ${d.crew.name} ${d.invoice ? "re-sent" : "sent"} their invoice: ${usd(total, 2)}${extras.length ? ` (incl. ${extras.length} extra${extras.length === 1 ? "" : "s"} ${usd(extraTotal, 2)})` : ""}` } });
    const reviewers = (await invoiceReviewers(d.job.id)).filter((id) => id !== s.user.id);
    await notify(reviewers, "sub_invoice", { title: `🧾 Invoice from ${d.crew.name}`,
      body: `${usd(total, 2)} for ${d.job.customer} (#${d.job.number})${extras.length ? `, ${extras.length} extra${extras.length === 1 ? "" : "s"}` : ""}. Review it on Payouts.`,
      url: `/payouts?tab=sub&show=invoices`, tag: `sub-invoice-${inv.id}` }, { alert: "sub_invoice", actorId: s.user.id }).catch((e) => console.error("sub invoice push", e));
    revalidatePath("/crew/invoices"); revalidatePath("/crew"); revalidatePath("/payouts");
    return { ok: `Invoice sent: ${usd(total, 2)}. The office will review it and you'll get a notification when it's approved.` };
  } catch (e) { return { error: (e as Error).message }; }
}
