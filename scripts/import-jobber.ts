/**
 * Loads the Jobber export (JSON files written by the read-only export) into the CRM database.
 * Safe to re-run: every record is upserted on its Jobber id. The same import runs from
 * Settings > Import from Jobber in the app.
 *
 *   JOBBER_EXPORT_DIR=/path/to/jobber-export npm run import:jobber
 */
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";
import { EXPORT_ENTITIES, runImport, type ExportData } from "../src/lib/jobber-import";

const db = new PrismaClient();
const DIR = process.env.JOBBER_EXPORT_DIR ?? "/mnt/project-files/jobber-export";

async function main() {
  const data: ExportData = {};
  for (const k of EXPORT_ENTITIES) {
    const f = path.join(DIR, `${k}.json`);
    if (fs.existsSync(f)) data[k] = JSON.parse(fs.readFileSync(f, "utf8"));
  }
  const res = await runImport(db, data, { step: 0, offset: 0 });
  await db.auditLog.create({ data: { entity: "import", entityId: "jobber", action: "import", changes: res.stats } });
  console.table(res.stats);
}

main().finally(() => db.$disconnect());
