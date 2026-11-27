/**
 * Combines the Jobber export's JSON files into one file to upload at Settings > Import from Jobber.
 *
 *   npx tsx scripts/bundle-jobber-export.ts /path/to/jobber-export out/jobber-data.json
 */
import fs from "node:fs";
import path from "node:path";
import { EXPORT_ENTITIES } from "../src/lib/jobber-import";

const [dir = "/mnt/project-files/jobber-export", out = "jobber-data.json"] = process.argv.slice(2);
const bundle: Record<string, unknown> = {};
for (const k of EXPORT_ENTITIES) {
  const f = path.join(dir, `${k}.json`);
  if (fs.existsSync(f)) bundle[k] = JSON.parse(fs.readFileSync(f, "utf8"));
}
fs.writeFileSync(out, JSON.stringify(bundle));
console.log(`Wrote ${out}: ${Object.entries(bundle).map(([k, v]) => `${k} ${(v as unknown[]).length}`).join(", ")}`);
