// Connections really close after use, for normal queries, saves, raw SQL and pictures (src/lib/db.ts, src/lib/db-release.ts).
// Run:  DATABASE_URL=postgresql://…@localhost:5432/… node --require ./tests/integration/no-server-only.cjs --import tsx --test tests/integration/db-release-db.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";

const url = process.env.DATABASE_URL ?? "";
const skip = !/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) && "needs a local DATABASE_URL";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("no connection is left once idle, and a slow transaction isn't cut off", { skip }, async () => {
  const kept: Promise<unknown>[] = [];
  (globalThis as unknown as Record<symbol, unknown>)[Symbol.for("@next/request-context")] = { get: () => ({ waitUntil: (p: Promise<unknown>) => kept.push(p) }) };
  // A name of our own, so other tests running on the same database aren't counted.
  const name = `release-${process.pid}`, u = new URL(url);
  u.searchParams.set("application_name", name);
  process.env.DATABASE_URL = u.toString();
  const { db } = await import("../../src/lib/db");
  const watch = new Client({ connectionString: url });
  await watch.connect();
  const open = async () => Number((await watch.query("select count(*) c from pg_stat_activity where application_name = $1", [name])).rows[0].c);
  const settled = async () => { await Promise.all(kept); await wait(20); return open(); };
  try {
    await Promise.all(Array.from({ length: 12 }, () => db.role.count()));
    assert.ok((await open()) > 0 && (await open()) <= 5);
    assert.equal(await settled(), 0, "after ordinary queries");

    await db.$queryRaw`SELECT 1`;
    assert.equal(await settled(), 0, "after raw SQL");

    // Longer between two steps than the idle time: the save keeps its connection until it commits.
    const n = await db.$transaction(async (tx) => { const a = await tx.role.count(); await wait(400); return [a, await tx.role.count()]; });
    assert.equal(n[0], n[1]);
    assert.equal(await settled(), 0, "after a transaction");

    // A list of saves is still all or nothing: the second one fails, so the first is undone.
    const key = `release-test-${process.pid}`;
    const add = () => db.role.create({ data: { key, name: key, permissions: {} } });
    await assert.rejects(db.$transaction([add(), add()]));
    assert.equal(await db.role.count({ where: { key } }), 0);
    assert.equal(await settled(), 0, "after a failed save");

    await db.product.findMany({ take: 1 }); // could return a picture, so it goes through Prisma's own engine
    assert.equal(await settled(), 0, "after a picture");
    await Promise.all([db.product.findMany({ take: 1 }), db.role.count()]); // and both reconnect by themselves
    assert.equal(await settled(), 0, "after reconnecting");
  } finally { await watch.end(); }
});
