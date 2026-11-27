"use server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseClientsCsv, parseExport, runImport, STEP_NAMES, type ExportData, type Stats } from "@/lib/jobber-import";

/** Each call works for this long, well inside Netlify's 10-second limit per request. */
const BUDGET_MS = 6000;

export type ImportState = { batchId: string; done: boolean; overall: number; stepName: string; stats: Stats; error?: string };

export async function uploadJobberExport(formData: FormData): Promise<{ batchId?: string; error?: string; counts?: Record<string, number> }> {
  const { user } = await requireAccess("settings", "edit");
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a file first." };
  let data: ExportData;
  try {
    const text = await file.text();
    data = /\.csv$/i.test(file.name) ? parseClientsCsv(text) : parseExport(JSON.parse(text));
  } catch (e) {
    return { error: `${file.name}: ${e instanceof SyntaxError ? "this file isn't valid JSON." : (e as Error).message}` };
  }
  const batch = await db.importBatch.create({ data: { data: data as Prisma.InputJsonValue, createdById: user.id } });
  await audit(user.id, "import", batch.id, "upload", { file: file.name, size: file.size });
  return { batchId: batch.id, counts: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])) };
}

export async function runJobberImportStep(batchId: string): Promise<ImportState> {
  const { user } = await requireAccess("settings", "edit");
  const batch = await db.importBatch.findUniqueOrThrow({ where: { id: batchId } });
  const stats = (batch.stats ?? {}) as Stats;
  if (batch.status === "done") return { batchId, done: true, overall: 1, stepName: "Done", stats };
  try {
    const res = await runImport(db, batch.data as ExportData, { step: batch.step, offset: batch.offset }, stats, BUDGET_MS);
    await db.importBatch.update({ where: { id: batchId }, data: {
      step: res.cursor.step, offset: res.cursor.offset, stats: res.stats, status: res.done ? "done" : "running", error: null,
      // The uploaded records aren't needed once loaded; keep the stats only.
      ...(res.done ? { data: {} } : {}),
    } });
    if (res.done) await audit(user.id, "import", batchId, "import", res.stats);
    return { batchId, done: res.done, overall: res.overall, stepName: res.stepName, stats: res.stats };
  } catch (e) {
    const error = (e as Error).message.slice(0, 500);
    await db.importBatch.update({ where: { id: batchId }, data: { status: "failed", error } });
    return { batchId, done: false, overall: 0, stepName: STEP_NAMES[batch.step] ?? "", stats, error };
  }
}
