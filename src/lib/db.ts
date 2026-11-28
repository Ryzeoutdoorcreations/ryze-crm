import { PrismaClient } from "@prisma/client";

/**
 * Supabase's suggested Prisma address includes connection_limit=1, which makes every query on a page
 * wait in line even when the code asks for several at once. The transaction pooler (port 6543) is built
 * for many short connections, so allow a few per server instance and let page queries run side by side.
 */
function databaseUrl() {
  const raw = process.env.DATABASE_URL;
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

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient({ datasourceUrl: databaseUrl(), log: process.env.LOG_QUERIES ? ["query"] : [] });
if (process.env.NODE_ENV !== "production") g.prisma = db;
