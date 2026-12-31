"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { emailReady, renderEmail, sendEmail, siteUrl } from "@/lib/email";
import { canManagePaperwork, loadPacket, pendingPaperwork, sha256, startPaperwork } from "@/lib/onboarding";
import { cleanLayout, isSensitive } from "@/lib/onboarding-layout";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (q: string, tab = "") => redirect(`/settings/onboarding?${tab ? `tab=${tab}&` : ""}${q}`);
const ok = (m: string, tab = "") => back(`ok=${encodeURIComponent(m)}`, tab);
const fail = (m: string, tab = "") => back(`error=${encodeURIComponent(m)}`, tab);

async function manager() {
  const s = await requireAccess("settings");
  if (!canManagePaperwork(s.user.role.key)) redirect("/settings?denied=onboarding");
  return s;
}

/** New packet from the browser: the PDF, a picture of each page and the fields the browser found in it. */
export async function createPacket(f: FormData): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { user } = await manager();
  const name = str(f, "name"), file = f.get("pdf");
  if (!name) return { ok: false, error: "Give the packet a name, e.g. Brand Ambassador." };
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Pick the PDF." };
  const pdf = Buffer.from(await file.arrayBuffer());
  if (pdf.subarray(0, 5).toString() !== "%PDF-") return { ok: false, error: "That file isn't a PDF." };
  let sizes: [number, number][];
  try { sizes = JSON.parse(str(f, "sizes")); } catch { return { ok: false, error: "Couldn't read the PDF's pages. Try again." }; }
  const pageCount = sizes.length;
  if (!pageCount || pageCount > 60) return { ok: false, error: "The PDF needs 1 to 60 pages." };
  const pages: { page: number; mime: string; data: Buffer }[] = [];
  for (let i = 1; i <= pageCount; i++) {
    const img = f.get(`page-${i}`);
    if (img instanceof File && img.size) pages.push({ page: i, mime: img.type === "image/png" ? "image/png" : "image/jpeg", data: Buffer.from(await img.arrayBuffer()) });
  }
  let layout;
  try { layout = cleanLayout(JSON.parse(str(f, "layout")), pageCount); } catch { layout = { sections: [], fields: [] }; }
  const roleKeys = f.getAll("roleKeys").map(String).filter(Boolean);
  const p = await db.onboardingPacket.create({ data: { name: name.slice(0, 120), roleKeys, pdf, pdfSha256: sha256(pdf), pageCount, pageSizes: sizes, layout, createdById: user.id, active: false, pages: { create: pages } } });
  await audit(user.id, "onboarding_packet", p.id, "create", { name, pages: pageCount, fields: layout.fields.length });
  revalidatePath("/settings/onboarding");
  return { ok: true, id: p.id };
}

/** Saves the editor: name, roles, on/off and the steps and fields. */
export async function savePacket(f: FormData): Promise<{ ok: boolean; error?: string }> {
  const { user } = await manager();
  const id = str(f, "id");
  const p = await db.onboardingPacket.findUnique({ where: { id }, select: { pageCount: true } });
  if (!p) return { ok: false, error: "This packet was deleted." };
  let layout;
  try { layout = cleanLayout(JSON.parse(str(f, "layout")), p.pageCount); } catch { return { ok: false, error: "Couldn't save the fields. Refresh and try again." }; }
  const name = str(f, "name");
  if (!name) return { ok: false, error: "Give the packet a name." };
  await db.onboardingPacket.update({ where: { id }, data: { name: name.slice(0, 120), roleKeys: f.getAll("roleKeys").map(String).filter(Boolean), active: str(f, "active") === "1", layout } });
  await audit(user.id, "onboarding_packet", id, "update", { fields: layout.fields.length });
  revalidatePath("/settings/onboarding");
  return { ok: true };
}

export async function togglePacket(f: FormData) {
  const { user } = await manager();
  const id = str(f, "id"), active = str(f, "active") === "1";
  await db.onboardingPacket.update({ where: { id }, data: { active } });
  await audit(user.id, "onboarding_packet", id, active ? "turned_on" : "turned_off");
  revalidatePath("/settings/onboarding");
  ok(active ? "Turned on. New logins with its roles will get it." : "Turned off. New logins won't get it.");
}

export async function deletePacket(f: FormData) {
  const { user } = await manager();
  const id = str(f, "id");
  const used = await db.onboardingSubmission.count({ where: { packetId: id } });
  if (used) fail("Someone has already been sent this packet, so it's kept for their records. Turn it off instead.");
  await db.onboardingPacket.delete({ where: { id } });
  await audit(user.id, "onboarding_packet", id, "delete");
  revalidatePath("/settings/onboarding");
  ok("Packet deleted.");
}

/** Sends paperwork to someone who already has a login (for example, someone added before this existed). */
export async function sendPaperwork(f: FormData) {
  const { user } = await manager();
  const userId = str(f, "userId"), packetId = str(f, "packetId");
  const target = await db.user.findUnique({ where: { id: userId }, select: { name: true, active: true } });
  if (!target?.active) fail("Pick someone with an active login.", "people");
  if (!(await db.onboardingPacket.findUnique({ where: { id: packetId }, select: { id: true } }))) fail("Pick a packet.", "people");
  await startPaperwork(userId, user.id, packetId);
  await audit(user.id, "onboarding", userId, "sent", { packetId });
  const sent = await remindEmail(userId, user.id);
  revalidatePath("/settings/onboarding");
  ok(`${target!.name} will see the paperwork next time they open RyzeOS.${sent ? " We emailed them too." : ""}`, "people");
}

export async function remindPaperwork(f: FormData) {
  const { user } = await manager();
  const id = str(f, "id");
  const s = await db.onboardingSubmission.findUnique({ where: { id }, select: { userId: true, status: true, user: { select: { name: true, mustChangePassword: true } } } });
  if (!s || s.status !== "pending") fail("That paperwork is already finished.", "people");
  if (s!.user.mustChangePassword) fail(`${s!.user.name} hasn't signed in yet. Use "Resend welcome email" in Settings → Users so they get a new temporary password.`, "people");
  const sent = await remindEmail(s!.userId, user.id);
  await db.onboardingSubmission.update({ where: { id }, data: { remindedAt: new Date() } });
  await audit(user.id, "onboarding", id, "reminded");
  revalidatePath("/settings/onboarding");
  if (sent) ok(`Reminder sent to ${s!.user.name}.`, "people");
  fail("Email isn't connected yet (Settings → Integrations → Email).", "people");
}

async function remindEmail(userId: string, byId: string) {
  if (!(await emailReady())) return false;
  const [u, by] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
    db.user.findUnique({ where: { id: byId }, select: { name: true, email: true } }),
  ]);
  if (!u) return false;
  // The paperwork they'll see first. Something short like the Commission Amendment asks for no bank details, so the email doesn't either.
  const next = await pendingPaperwork(userId), packet = next && await loadPacket(next.packetId);
  const short = !!packet && !packet.layout.fields.some(isSensitive);
  const { html, text } = renderEmail(short ? {
    greeting: `Hi ${u.name.split(" ")[0] || "there"},`,
    paragraphs: [`Your ${packet.name} is waiting in RyzeOS. Sign in to read it and e-sign it; the rest of RyzeOS opens again as soon as you're done.`],
    button: { label: "Read and sign", url: `${siteUrl()}/onboarding` },
    signoff: "Thanks,",
  } : {
    greeting: `Hi ${u.name.split(" ")[0] || "there"},`,
    paragraphs: ["Your onboarding paperwork is waiting in RyzeOS. Sign in to fill it out and e-sign it; the rest of RyzeOS opens as soon as you're done.", "It takes about 15 minutes. Have your bank's routing and account numbers handy for direct deposit."],
    button: { label: "Open my paperwork", url: `${siteUrl()}/onboarding` },
    signoff: "Thanks,",
  });
  try { await sendEmail({ to: u.email, subject: short ? `Please sign: ${packet.name}` : "Your Ryze onboarding paperwork", html, text, replyTo: by?.email }); return true; } catch { return false; }
}

/** Lets someone in without paperwork (e.g. they signed on paper). Kept on record with the reason. */
export async function skipPaperwork(f: FormData) {
  const { user } = await manager();
  const id = str(f, "id"), reason = str(f, "reason").slice(0, 300);
  const s = await db.onboardingSubmission.findUnique({ where: { id }, select: { status: true, user: { select: { name: true } } } });
  if (!s || s.status !== "pending") fail("That paperwork is already finished.", "people");
  await db.onboardingSubmission.update({ where: { id }, data: { status: "skipped", skippedById: user.id, skippedAt: new Date(), skipReason: reason || null, answers: undefined, signature: null } });
  await audit(user.id, "onboarding", id, "skipped", { reason });
  revalidatePath("/", "layout");
  ok(`${s!.user.name} can use RyzeOS now without the paperwork.`, "people");
}

/** Puts a skipped one back, so they have to finish it after all. */
export async function reopenPaperwork(f: FormData) {
  const { user } = await manager();
  const id = str(f, "id");
  const s = await db.onboardingSubmission.findUnique({ where: { id }, select: { status: true, user: { select: { name: true } } } });
  if (!s || s.status !== "skipped") fail("Only skipped paperwork can be reopened.", "people");
  await db.onboardingSubmission.update({ where: { id }, data: { status: "pending", skippedById: null, skippedAt: null, skipReason: null } });
  await audit(user.id, "onboarding", id, "reopened");
  revalidatePath("/", "layout");
  ok(`${s!.user.name} will need to finish the paperwork next time they open RyzeOS.`, "people");
}
