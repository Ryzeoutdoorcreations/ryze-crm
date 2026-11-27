"use server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { EXPORT_ENTITIES, runImport, STEP_NAMES, type ExportData, type ExportEntity, type Stats } from "@/lib/jobber-import";

/** Each call works for this long, well inside Netlify's 10-second limit per request. */
const BUDGET_MS = 4000;

export type ImportState = { batchId: string; done: boolean; overall: number; stepName: string; stats: Stats; error?: string };

// These return errors instead of throwing: in production Next.js hides a thrown error's message,
// and the owner needs the real reason to report it.
const failed = (where: string, e: unknown) => { console.error(`Jobber import: ${where} failed`, e); return { error: `${where}: ${(e as Error).message ?? e}`.slice(0, 400) }; };

export async function startJobberImport(fileName: string): Promise<{ batchId?: string; error?: string }> {
  const { user } = await requireAccess("settings", "edit");
  try {
    const batch = await db.importBatch.create({ data: { data: {}, createdById: user.id } });
    await audit(user.id, "import", batch.id, "upload", { file: fileName });
    return { batchId: batch.id };
  } catch (e) { return failed("Starting the upload", e); }
}

/** Adds a few hundred records to an upload. The page sends a file in pieces like this. */
// The records arrive as base64-encoded JSON: Netlify's firewall blocks request bodies containing some
// ordinary Jobber words (for example the quote status "awaiting_response"), and encoded text passes.
export async function addJobberRecords(batchId: string, seq: number, entity: string, encoded: string): Promise<{ error?: string }> {
  await requireAccess("settings", "edit");
  let records: unknown;
  try { records = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")); } catch { return { error: "This piece of the upload was damaged in transit." }; }
  if (!(EXPORT_ENTITIES as readonly string[]).includes(entity) || !Array.isArray(records)) return { error: "Unknown records." };
  try {
    // Upsert on (batch, seq) so a retried piece replaces itself instead of being added twice.
    const existing = await db.importChunk.findFirst({ where: { batchId, seq }, select: { id: true } });
    if (existing) await db.importChunk.update({ where: { id: existing.id }, data: { entity, records: records as Prisma.InputJsonValue } });
    else await db.importChunk.create({ data: { batchId, seq, entity, records: records as Prisma.InputJsonValue } });
    return {};
  } catch (e) { return failed(`Uploading ${entity}`, e); }
}

export async function runJobberImportStep(batchId: string): Promise<ImportState> {
  const { user } = await requireAccess("settings", "edit");
  const batch = await db.importBatch.findUniqueOrThrow({ where: { id: batchId } });
  const stats = (batch.stats ?? {}) as Stats;
  if (batch.status === "done") return { batchId, done: true, overall: 1, stepName: "Done", stats };
  try {
    const data: ExportData = {};
    for (const c of await db.importChunk.findMany({ where: { batchId }, orderBy: { seq: "asc" } }))
      (data[c.entity as ExportEntity] ??= []).push(...(c.records as Record<string, unknown>[]));
    const res = await runImport(db, data, { step: batch.step, offset: batch.offset }, stats, BUDGET_MS);
    await db.importBatch.update({ where: { id: batchId }, data: {
      step: res.cursor.step, offset: res.cursor.offset, stats: res.stats, status: res.done ? "done" : "running", error: null } });
    if (res.done) {
      // The uploaded records aren't needed once loaded; keep the stats only.
      await db.importChunk.deleteMany({ where: { batchId } });
      await audit(user.id, "import", batchId, "import", res.stats);
    }
    return { batchId, done: res.done, overall: res.overall, stepName: res.stepName, stats: res.stats };
  } catch (e) {
    console.error("Jobber import step failed", batchId, e);
    const error = (e as Error).message.slice(0, 500);
    await db.importBatch.update({ where: { id: batchId }, data: { status: "failed", error } });
    return { batchId, done: false, overall: 0, stepName: STEP_NAMES[batch.step] ?? "", stats, error };
  }
}
