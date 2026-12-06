"use server";
/** Teach Onyx (Owner/Admin): add, edit, review, switch off and delete knowledge base facts; read documents into drafts. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { canManageAcademy } from "@/lib/academy-server";
import { extractFacts, factData, invalidateKnowledge } from "@/lib/onyx-knowledge";

const HOME = "/academy/manage/onyx";
async function admin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  return s;
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (msg: string, to = HOME): never => { invalidateKnowledge(); revalidatePath(HOME); redirect(`${to}${to.includes("?") ? "&" : "?"}ok=${encodeURIComponent(msg)}`); };

export async function saveFactAction(f: FormData) {
  const s = await admin();
  const id = str(f, "id");
  const question = str(f, "question"), answer = str(f, "answer");
  if (question.length < 3 || !answer) redirect(`${id ? `${HOME}/${id}` : HOME}?err=${encodeURIComponent("Add a question and an answer.")}`);
  const data = {
    ...factData({ topic: str(f, "topic"), question, answer, keywords: str(f, "keywords"), audience: str(f, "audience") }),
    source: str(f, "source") === "general" ? "general" : "ryze",
    status: ["live", "off", "draft"].includes(str(f, "status")) ? str(f, "status") : "live",
    reviewed: id ? f.get("reviewed") === "on" : true,
    updatedById: s.user.id,
  };
  if (id) {
    await db.onyxFact.update({ where: { id }, data });
    await audit(s.user.id, "onyx_fact", id, "update", {});
  } else {
    const n = await db.onyxFact.create({ data: { ...data, createdById: s.user.id } });
    await audit(s.user.id, "onyx_fact", n.id, "create", {});
    const miss = str(f, "missId");
    if (miss) await db.onyxMiss.update({ where: { id: miss }, data: { resolved: true } }).catch(() => null);
  }
  done(id ? "Saved." : "Added. Onyx will use it right away.");
}

export async function reviewFactAction(f: FormData) {
  const s = await admin();
  await db.onyxFact.update({ where: { id: str(f, "id") }, data: { reviewed: true, status: "live", updatedById: s.user.id } });
  done("Marked reviewed.", str(f, "ret") || HOME);
}

export async function setFactStatusAction(f: FormData) {
  const s = await admin();
  const status = str(f, "status");
  if (!["live", "off"].includes(status)) redirect(HOME);
  await db.onyxFact.update({ where: { id: str(f, "id") }, data: { status, updatedById: s.user.id } });
  done(status === "live" ? "Turned on." : "Turned off. Onyx won't use it.", str(f, "ret") || HOME);
}

export async function deleteFactAction(f: FormData) {
  const s = await admin();
  const id = str(f, "id");
  await db.onyxFact.delete({ where: { id } }).catch(() => null);
  await audit(s.user.id, "onyx_fact", id, "delete", {});
  done("Deleted.");
}

export async function keepAllDraftsAction() {
  const s = await admin();
  const r = await db.onyxFact.updateMany({ where: { status: "draft" }, data: { status: "live", reviewed: true, updatedById: s.user.id } });
  done(`${r.count} facts added for Onyx.`);
}
export async function dropAllDraftsAction() {
  await admin();
  const r = await db.onyxFact.deleteMany({ where: { status: "draft" } });
  done(`${r.count} drafts deleted.`);
}

export async function dismissMissAction(f: FormData) {
  await admin();
  await db.onyxMiss.update({ where: { id: str(f, "id") }, data: { resolved: true } }).catch(() => null);
  done("Removed from the list.");
}

/** Reads a pasted text and/or file and saves the suggested facts as drafts to review. */
export async function importAction(f: FormData) {
  const s = await admin();
  const file = f.get("file");
  let input: { text?: string; file?: { mime: string; data: Buffer } } = { text: str(f, "text") };
  if (file instanceof File && file.size > 0) {
    if (file.size > 4_500_000) redirect(`${HOME}/import?err=${encodeURIComponent("That file is over 4.5 MB. Try fewer pages or a smaller photo.")}`);
    const mime = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "text/plain");
    input = { ...input, file: { mime, data: Buffer.from(await file.arrayBuffer()) } };
  }
  const r = await extractFacts(s.user.id, input);
  if ("error" in r) redirect(`${HOME}/import?err=${encodeURIComponent(r.error)}`);
  const source = str(f, "source") === "general" ? "general" : "ryze";
  await db.onyxFact.createMany({ data: r.facts.map((x) => ({ ...factData(x), source, status: "draft", reviewed: false, createdById: s.user.id, updatedById: s.user.id })) });
  revalidatePath(HOME);
  redirect(`${HOME}?ok=${encodeURIComponent(`Found ${r.facts.length} facts. Check them below, then keep or delete.`)}#drafts`);
}
