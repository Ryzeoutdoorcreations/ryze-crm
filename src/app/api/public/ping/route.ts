/**
 * Speed check (2026-12-03): which server region answered, whether it had just started (a "cold start"), and how long
 * the database takes to answer from there. Supabase is in us-west-2 (Oregon), so `region` should say us-west-2 and
 * each database trip should take a few milliseconds; 50+ ms means the site's functions run in another region
 * (Netlify: Project configuration > Build & deploy > Functions region). Shows no customer data.
 */
import { db, poolMax } from "@/lib/db";

export const dynamic = "force-dynamic";

let started: number | null = null;

/** Whether the app reaches the database through Supabase's pooler (port 6543), which it should on Netlify. No address is shown. */
function viaPooler() {
  try { return new URL(process.env.DATABASE_URL ?? "").port === "6543"; } catch { return null; }
}

export async function GET() {
  const cold = started === null;
  started ??= Date.now();
  const trips: number[] = [];
  let error: string | null = null;
  try {
    for (let i = 0; i < 4; i++) {
      const t = performance.now();
      await db.$queryRaw`SELECT 1`;
      trips.push(Math.round((performance.now() - t) * 10) / 10);
    }
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 200) : "database error";
  }
  return Response.json(
    { region: process.env.AWS_REGION ?? process.env.NETLIFY_REGION ?? null, coldStart: cold, upForSeconds: Math.round((Date.now() - started) / 1000), dbMs: trips, driver: process.env.DB_DRIVER === "engine" ? "engine" : "pg", pooler: viaPooler(), poolMax: poolMax(), error },
    { headers: { "cache-control": "no-store" } },
  );
}
