import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

/**
 * How the app talks to Supabase.
 *
 * Supabase's pooler (port 6543) needs Prisma's `pgbouncer=true` mode, and in that mode Prisma's built-in driver wraps
 * every single query in BEGIN / DEALLOCATE ALL / … / COMMIT: six trips to the database instead of one (measured
 * 2026-12-03: 296 ms vs 52 ms per query at a 50 ms round trip). Pages run dozens of queries, so that alone made every
 * screen and save several times slower than it needed to be.
 *
 * The `pg` driver (through Prisma's driver adapter) sends each query in one trip and works with the pooler as is,
 * so that is the default. Set DB_DRIVER=engine in Netlify to go back to the old driver if anything ever looks wrong.
 */
function cleanUrl(raw: string) {
  try {
    const url = new URL(raw);
    // Prisma-only options (pg doesn't know them); TLS is set below so pg doesn't apply its own stricter sslmode rules.
    for (const k of ["pgbouncer", "connection_limit", "pool_timeout", "schema", "sslmode", "sslaccept", "statement_cache_size"]) url.searchParams.delete(k);
    return url.toString();
  } catch {
    return raw;
  }
}

function isLocal(raw: string) {
  try { return ["localhost", "127.0.0.1", "::1"].includes(new URL(raw).hostname); } catch { return false; }
}

/** The old driver: Prisma's own engine. connection_limit=1 from Supabase's suggested address made queries wait in line. */
function engineUrl(raw: string | undefined) {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.port === "6543" || url.searchParams.get("pgbouncer") === "true") {
      url.searchParams.set("pgbouncer", "true");
      url.searchParams.set("connection_limit", "8");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function makeClient() {
  const raw = process.env.DATABASE_URL;
  const log: ("query")[] = process.env.LOG_QUERIES ? ["query"] : [];
  if (!raw || process.env.DB_DRIVER === "engine") return new PrismaClient({ datasourceUrl: engineUrl(raw), log });
  const pool = new Pool({
    connectionString: cleanUrl(raw),
    // Same as Prisma's default "prefer": encrypted, without checking the certificate chain.
    ssl: isLocal(raw) ? undefined : { rejectUnauthorized: false },
    max: 8,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  // A connection the pooler closed while idle must not crash the server; the pool just opens a new one.
  pool.on("error", (e) => console.error("[db] idle connection closed:", e.message));
  return new PrismaClient({ adapter: new PrismaPg(pool), log });
}

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? makeClient();
if (process.env.NODE_ENV !== "production") g.prisma = db;
