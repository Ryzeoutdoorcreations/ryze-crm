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

    // Picture reads landing just before, during and just after the real driver's disconnect (100 ms after the last one):
    // each must return its row, and nothing may stay connected afterwards.
    const picture = await db.product.create({ data: { name, category: "Test", price: 1, imageData: Buffer.alloc(200_000, 7) }, select: { id: true } });
    try {
      const read = async () => assert.equal((await db.product.findUniqueOrThrow({ where: { id: picture.id } })).imageData?.length, 200_000);
      for (let ms = 90; ms <= 125; ms++) { await read(); await wait(ms); await Promise.all([read(), read()]); }
      assert.equal(await settled(), 0, "after reads during disconnects");
    } finally { await db.product.delete({ where: { id: picture.id }, select: { id: true } }); }
  } finally { await watch.end(); }
});

test("a picture read arriving while the real engine is disconnecting isn't interrupted", { skip }, async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { releaseWhenIdle } = await import("../../src/lib/db-release");
  const engine = new PrismaClient({ datasourceUrl: url });
  let begun = () => {}, inFlight = false;
  const track = releaseWhenIdle(async () => { inFlight = true; const d = engine.$disconnect(); begun(); await d; inFlight = false; }, { idleMs: 5, oneAtATime: true });
  const slow = () => track(() => engine.$queryRaw<{ n: number }[]>`SELECT octet_length(decode(repeat('07', 100000), 'hex')) AS n, pg_sleep(0.03)::text`);
  for (const gap of [0, 0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6]) {
    const start = new Promise<void>((r) => { begun = r; });
    await slow();
    await start;
    if (gap) await wait(gap); else assert.ok(inFlight, "the read lands inside the disconnect");
    const rows = await Promise.all([slow(), slow()]);
    assert.deepEqual(rows.map((r) => r[0].n), [100_000, 100_000]);
    await wait(30);
  }
  await engine.$disconnect();
});
