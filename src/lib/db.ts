import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { IDLE_MS, poolCloser, releaseWhenIdle, retryWhenFull } from "./db-release";
import { retryRead } from "./db-retry";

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
function engineUrl(raw: string | undefined, limit = 8) {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.port === "6543" || url.searchParams.get("pgbouncer") === "true") {
      url.searchParams.set("pgbouncer", "true");
      url.searchParams.set("connection_limit", String(limit));
    }
    return url.toString();
  } catch {
    return raw;
  }
}

/**
 * Connections each server copy may open (launch check, 2026-12-07). On Netlify every request that runs at the same time
 * gets its own copy of the server (a function instance). Supabase's pooler takes 200 connections in all (Micro compute),
 * so 5 per copy fits about 40 copies working at the same moment, and every screen measured about as fast as with 8
 * (1,320 loads: p95 186 ms vs 174 ms). Copies waiting for their next request hold none (src/lib/db-release.ts).
 * DB_POOL_MAX in Netlify changes it.
 */
export function poolMax() {
  const n = Number(process.env.DB_POOL_MAX);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? Math.floor(n) : 5;
}

function makeClient() {
  const raw = process.env.DATABASE_URL;
  const log: ("query")[] = process.env.LOG_QUERIES ? ["query"] : [];
  if (!raw || process.env.DB_DRIVER === "engine") return new PrismaClient({ datasourceUrl: engineUrl(raw), log });
  const pool = new Pool({
    connectionString: cleanUrl(raw),
    // Same as Prisma's default "prefer": encrypted, without checking the certificate chain.
    ssl: isLocal(raw) ? undefined : { rejectUnauthorized: false },
    max: poolMax(),
    idleTimeoutMillis: IDLE_MS,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  // A connection the pooler closed while idle must not crash the server; the pool just opens a new one.
  pool.on("error", (e) => console.error("[db] idle connection closed:", e.message));
  const track = releaseWhenIdle(poolCloser(pool));
  return withBlobRouting(new PrismaClient({ adapter: new PrismaPg(retryWhenFull(pool)), log }), raw, log, track);
}

/**
 * Pictures and files (Bytes columns) through the pg driver: blank New quote screen (2026-12-03).
 *
 * Prisma's pg adapter (6.2.x) hands every Bytes value to Prisma as a plain list of numbers, one per byte, so a 2 MB photo
 * becomes a 2-million-item list: about 35x slower than the old driver and many times the memory (measured: 2 MB read in
 * 429 ms vs 12 ms). The quote page loaded the whole price book with every product's photo, which on the live price book
 * ran the server out of time/memory and left a blank screen after tapping New quote.
 *
 * So any read that can return a Bytes value goes through Prisma's own engine (fast with bytes), and saves that would
 * hand the saved row back leave the Bytes columns out of what comes back. Everything else stays on the fast pg driver.
 */
type ModelInfo = { bytes: string[]; relations: Record<string, string> };
const MODELS: Record<string, ModelInfo> = Object.fromEntries(Prisma.dmmf.datamodel.models.map((m) => [m.name, {
  bytes: m.fields.filter((f) => f.type === "Bytes").map((f) => f.name),
  relations: Object.fromEntries(m.fields.filter((f) => f.kind === "object").map((f) => [f.name, f.type])),
}]));
const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany"]);
/** Lookups that are safe to run again after a dropped connection (src/lib/db-retry.ts). */
const SAFE_TO_REPEAT = new Set([...READS, "count", "aggregate", "groupBy"]);
const ROW_WRITES = new Set(["create", "update", "upsert", "delete", "createManyAndReturn", "updateManyAndReturn"]);

type Args = { select?: Record<string, unknown> | null; include?: Record<string, unknown> | null; omit?: Record<string, boolean> | null } | undefined;

/** Could this query's result hold a Bytes value (on this model or any model it includes)? */
export function returnsBytes(model: string, args: Args, depth = 0): boolean {
  const info = MODELS[model];
  if (!info || depth > 8) return false;
  const nested = (key: string, val: unknown) =>
    !!info.relations[key] && !!val && returnsBytes(info.relations[key], val === true ? undefined : (val as Args), depth + 1);
  if (args?.select) {
    return Object.entries(args.select).some(([k, v]) => (info.bytes.includes(k) && !!v) || nested(k, v));
  }
  if (info.bytes.some((b) => !args?.omit?.[b])) return true;
  return Object.entries(args?.include ?? {}).some(([k, v]) => nested(k, v));
}

function withBlobRouting(client: PrismaClient, raw: string, log: ("query")[], track: ReturnType<typeof releaseWhenIdle>): PrismaClient {
  let engine: PrismaClient | undefined;
  const blobs = () => (engine ??= new PrismaClient({ datasourceUrl: engineUrl(raw, 2), log }));
  // The picture driver has no idle timer of its own: it is disconnected once idle and reconnects by itself.
  const trackBlobs = releaseWhenIdle(async () => { await engine?.$disconnect(); }, { oneAtATime: true });
  return client.$extends({
    query: {
      // Every query, raw SQL included, keeps this server copy awake until its connections are closed again.
      $allOperations: ({ args, query }) => track(() => query(args)),
    },
  }).$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          const a = args as Args;
          if (READS.has(operation) && returnsBytes(model, a)) {
            const key = model[0].toLowerCase() + model.slice(1);
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            return retryRead(() => trackBlobs(() => (blobs() as any)[key][operation](args)));
          }
          const bytes = MODELS[model]?.bytes ?? [];
          if (ROW_WRITES.has(operation) && bytes.length && !a?.select) {
            const omit = { ...Object.fromEntries(bytes.map((b) => [b, true])), ...(a?.omit ?? {}) };
            return query({ ...(args as object), omit } as typeof args);
          }
          return SAFE_TO_REPEAT.has(operation) ? retryRead(() => query(args)) : query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
}

const g = globalThis as unknown as { prisma?: PrismaClient };
/** One per server copy: the build can include this file more than once, and each would open its own connections. */
export const db = (g.prisma ??= makeClient());
