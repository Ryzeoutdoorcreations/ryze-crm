"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { canSeePergola, draftPergolaPo, isPergolaLine, managesPergolas, movePergola, setInstallDate, setSiteVisit } from "@/lib/pergola";
import { quoteWorkLines } from "@/lib/purchasing";
import { galleryStyles } from "@/lib/gallery";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const msg = (path: string, key: "ok" | "error", text: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;

async function guard(id: string, action: "view" | "edit" | "approve" = "edit") {
  const session = await requireAccess("pergola", action);
  if (!(await canSeePergola(session, id))) throw new Error("You can't see this pergola install.");
  return session;
}
function refresh(id: string) {
  revalidatePath("/pergolas"); revalidatePath(`/pergolas/${id}`);
}

/** Drag on the board, or the stage dropdown on a card. Column ids are the stage keys. */
export async function movePergolaAction(id: string, stage: string) {
  const session = await guard(id);
  await movePergola(id, stage, session.user.id);
  refresh(id);
}

/** The stage buttons on the install page. */
export async function setStageAction(f: FormData) {
  const id = str(f, "id");
  const session = await guard(id);
  const back = `/pergolas/${id}`;
  try { await movePergola(id, str(f, "stage"), session.user.id); }
  catch (e) { redirect(msg(back, "error", (e as Error).message)); }
  refresh(id);
  redirect(msg(back, "ok", "Stage updated."));
}

/** "2026-12-05T09:30" typed on an iPad in Arizona → that moment (Arizona has no daylight saving). */
const azTime = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(`${v}:00-07:00`) : null);
const azDay = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T07:00:00-07:00`) : null);

/** Site visit and install date. Booking a date moves the card forward by itself. */
export async function saveDatesAction(f: FormData) {
  const id = str(f, "id");
  const session = await guard(id);
  const back = `/pergolas/${id}`;
  const i = await db.pergolaInstall.findUniqueOrThrow({ where: { id }, select: { siteVisitAt: true, installAt: true } });
  const visit = str(f, "siteVisit"), install = str(f, "install");
  const visitAt = visit ? azTime(visit) : null, installAt = install ? azDay(install) : null;
  if ((visit && !visitAt) || (install && !installAt)) redirect(msg(back, "error", "Check the dates."));
  if (+(visitAt ?? 0) !== +(i.siteVisitAt ?? 0)) await setSiteVisit(id, visitAt, session.user.id);
  if (+(installAt ?? 0) !== +(i.installAt ?? 0)) await setInstallDate(id, installAt, session.user.id);
  refresh(id);
  redirect(msg(back, "ok", "Dates saved."));
}

export async function saveNotesAction(f: FormData) {
  const id = str(f, "id");
  const session = await guard(id);
  await db.pergolaInstall.update({ where: { id }, data: { notes: str(f, "notes").slice(0, 5000) || null } });
  await audit(session.user.id, "pergola_install", id, "notes");
  refresh(id);
  redirect(msg(`/pergolas/${id}`, "ok", "Notes saved."));
}

/** Managers pick who installs it. The installer gets a notification. */
export async function assignInstallerAction(f: FormData) {
  const id = str(f, "id");
  const session = await guard(id, "approve");
  const installerId = str(f, "installerId") || null;
  const i = await db.pergolaInstall.update({ where: { id }, data: { installerId }, select: { customer: { select: { displayName: true } }, items: true } });
  await audit(session.user.id, "pergola_install", id, "assign", { installerId });
  if (installerId && installerId !== session.user.id) {
    const { notify } = await import("@/lib/notifications");
    await notify([installerId], "pergola", { title: "Pergola install assigned to you", body: `${i.customer.displayName}: ${i.items.join(", ")}`, url: `/pergolas/${id}` }, { alert: "pergola_assigned" }).catch(() => {});
  }
  refresh(id);
  redirect(msg(`/pergolas/${id}`, "ok", installerId ? "Installer assigned." : "Installer removed."));
}

/** Drafts the pergola PO again from the contract (after the price book's ordering was fixed, say). Sent POs are left alone. */
export async function rebuildPergolaPoAction(f: FormData) {
  const id = str(f, "id");
  const session = await guard(id, "approve");
  const back = `/pergolas/${id}`;
  if (!can(session.perms, "purchasing", "create") || !managesPergolas(session.perms)) redirect(msg(back, "error", "You can't build purchase orders."));
  const i = await db.pergolaInstall.findUniqueOrThrow({ where: { id }, select: { contract: { select: { quoteId: true } } } });
  const styles = await galleryStyles();
  const lines = (await quoteWorkLines(i.contract?.quoteId)).filter((l) => isPergolaLine(l, styles));
  const n = lines.length ? await draftPergolaPo(id, lines, session.user.id) : 0;
  refresh(id);
  redirect(msg(back, n ? "ok" : "error", n ? "Pergola PO drafted again." : "Nothing drafted: the PO was already sent, or the contract has no pergola lines."));
}
