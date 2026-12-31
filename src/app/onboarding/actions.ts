"use server";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { notify } from "@/lib/notifications";
import { emailReady, renderEmail, sendEmail, siteUrl } from "@/lib/email";
import { companyInfo, loadPacket, PAPERWORK_ROLES, seal, sha256 } from "@/lib/onboarding";
import { buildSignedPdf } from "@/lib/onboarding-pdf";
import { autoValues, finalValues, isFile, isSensitive, isSign, okFile, problems, type Answers, type Layout } from "@/lib/onboarding-layout";

type Progress = { answers: Answers; signature: string | null; signedFields: Record<string, string>; step: number; consent: boolean };

const okSig = (s: string | null) => (s && s.startsWith("data:image/png;base64,") && s.length < 400_000 ? s : null);
const strings = (o: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) if (typeof v === "string" && k.length < 80) out[k] = v.slice(0, 4000);
  return out;
};
/** Answers, with uploads (photos/PDFs) taken whole instead of cut at 4,000 characters. Bad uploads are dropped. */
const answersOf = (o: unknown, layout: Layout): Answers => {
  const out = strings(o);
  const raw = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  for (const f of layout.fields) if (isFile(f)) { const v = raw[f.id]; if (typeof v === "string" && okFile(v)) out[f.id] = v; else delete out[f.id]; }
  return out;
};

async function mine() {
  const session = await getSession();
  if (!session) return null;
  const sub = await db.onboardingSubmission.findFirst({ where: { userId: session.user.id, status: "pending" }, orderBy: { createdAt: "asc" } });
  return sub ? { session, sub } : null;
}

/** Saves where they are, so they can stop and come back. SSN and bank numbers are left out on purpose. */
export async function saveProgress(p: Progress) {
  const m = await mine();
  if (!m) return { ok: false };
  const packet = await loadPacket(m.sub.packetId);
  if (!packet) return { ok: false };
  const answers = strings(p.answers);
  // Uploads are too big to save on every step; they're sent once, when they finish.
  for (const f of packet.layout.fields) if (isSensitive(f) || isFile(f)) delete answers[f.id];
  const h = await headers();
  await db.onboardingSubmission.update({ where: { id: m.sub.id }, data: {
    answers, signature: okSig(p.signature), signedFields: strings(p.signedFields), step: Math.max(0, Math.min(999, p.step | 0)),
    startedAt: m.sub.startedAt ?? new Date(),
    consentAt: p.consent ? m.sub.consentAt ?? new Date() : null,
    ...(p.consent && !m.sub.consentAt ? { ip: clientIp(h), userAgent: h.get("user-agent")?.slice(0, 400) ?? null } : {}),
  } });
  return { ok: true };
}

function clientIp(h: Headers) {
  return (h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || null;
}

/** Finish: check everything, make the signed PDF, lock it away, tell the owners. */
export async function submitPaperwork(p: Progress): Promise<{ ok: true; id: string } | { ok: false; error: string; step?: number }> {
  const m = await mine();
  if (!m) return { ok: false, error: "There's no paperwork waiting for you. Refresh the page." };
  const { session, sub } = m;
  const packet = await loadPacket(sub.packetId);
  if (!packet) return { ok: false, error: "This paperwork was removed. Ask the office." };
  if (!p.consent) return { ok: false, error: "Agree to sign electronically first.", step: 0 };
  const signature = okSig(p.signature);
  if (!signature) return { ok: false, error: "Draw your signature on the first step.", step: 0 };
  const answers = answersOf(p.answers, packet.layout), signedFields = strings(p.signedFields);
  const bad = problems(packet.layout.fields, answers, signedFields);
  const firstBad = packet.layout.fields.find((f) => bad[f.id]);
  if (firstBad) {
    const step = packet.layout.sections.findIndex((s) => s.id === firstBad.section) + 1;
    return { ok: false, error: `"${firstBad.label}": ${bad[firstBad.id]}`, step };
  }
  const full = await db.onboardingPacket.findUnique({ where: { id: packet.id }, select: { pdf: true, pdfSha256: true } });
  if (!full) return { ok: false, error: "This paperwork was removed. Ask the office." };

  const now = new Date();
  const h = await headers();
  const values = finalValues(packet.layout, answers, autoValues(session.user, await companyInfo(), now));
  // Only the signatures they actually tapped count.
  const signedOnly: Record<string, string> = {};
  for (const f of packet.layout.fields) if (isSign(f) && signedFields[f.id]) signedOnly[f.id] = signedFields[f.id];
  let pdf: Uint8Array;
  try {
    pdf = await buildSignedPdf(full.pdf, packet.layout, values, signature, {
      packetName: packet.name, signer: { name: session.user.name, email: session.user.email, id: session.user.id },
      consentAt: sub.consentAt ?? now, completedAt: now, signedFields: signedOnly,
      ip: clientIp(h) ?? sub.ip, userAgent: h.get("user-agent")?.slice(0, 400) ?? sub.userAgent, originalSha256: full.pdfSha256,
    });
  } catch (e) {
    console.error("onboarding pdf failed", e);
    return { ok: false, error: "Something went wrong making your signed copy. Try again, or tell the office." };
  }
  // Keep the everyday answers (birthday, emergency contact, favorites) for the team; SSN and bank numbers live only in the locked PDF.
  const keep: Answers = {};
  for (const f of packet.layout.fields) if (!isSensitive(f) && !isSign(f) && !isFile(f) && f.fill === "hire" && answers[f.id]) keep[f.id] = answers[f.id];
  await db.onboardingSubmission.update({ where: { id: sub.id }, data: {
    status: "done", completedAt: now, answers: keep, signature: null, signedFields: signedOnly,
    pdf: seal(pdf), pdfSha256: sha256(pdf), ip: clientIp(h) ?? sub.ip, userAgent: h.get("user-agent")?.slice(0, 400) ?? sub.userAgent,
    consentAt: sub.consentAt ?? now,
  } });
  await audit(session.user.id, "onboarding", sub.id, "signed", { packet: packet.name });

  // Tell the owners (bell for Owners and Admins, email to Owners).
  const managers = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: PAPERWORK_ROLES } } }, select: { id: true, email: true, name: true, role: { select: { key: true } } } });
  const url = `/settings/onboarding?tab=people#p-${sub.id}`;
  await notify(managers.map((u) => u.id), "onboarding", { title: `${session.user.name} signed their paperwork`, body: `${packet.name} is done. Tap to see the signed copy.`, url }, { alert: "paperwork_signed", actorId: session.user.id }).catch(() => {});
  if ((await emailReady())) {
    for (const o of managers.filter((u) => u.role.key === "owner")) {
      const { html, text } = renderEmail({
        greeting: `Hi ${o.name.split(" ")[0] || "there"},`,
        paragraphs: [`${session.user.name} finished and e-signed their paperwork (${packet.name}). They now have full access to RyzeOS.`,
          packet.layout.fields.some(isSensitive) ? "The signed copy has their tax number and bank details, so it isn't attached to this email. Open it in RyzeOS:" : "Open the signed copy in RyzeOS:"],
        details: [["Signed", now.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })], ["Email", session.user.email]],
        button: { label: "Open the signed copy", url: `${siteUrl()}${url}` },
      });
      await sendEmail({ to: o.email, subject: `${session.user.name} signed their onboarding paperwork`, html, text }).catch((e) => console.error("onboarding owner email", e));
    }
    const { html, text } = renderEmail({
      greeting: `Hi ${session.user.name.split(" ")[0] || "there"},`,
      paragraphs: [packet.layout.fields.some(isSensitive) ? `Thanks for finishing your ${packet.name} paperwork. Welcome to Ryze!` : `Thanks for signing the ${packet.name}.`, "You can open or download your signed copy any time from My account in RyzeOS."],
      button: { label: "Open RyzeOS", url: `${siteUrl()}/account` },
    });
    await sendEmail({ to: session.user.email, subject: "Your signed onboarding paperwork", html, text }).catch((e) => console.error("onboarding signer email", e));
  }
  // No revalidate here: it would re-render this page, which sends finished people home before they see "You're all set".
  return { ok: true, id: sub.id };
}
