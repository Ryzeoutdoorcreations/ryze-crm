// Closing database connections before Netlify pauses the server copy, and waiting when the pooler is full (src/lib/db-release.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { isConnectionLimit, releaseWhenIdle, retryWhenFull } from "../src/lib/db-release";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEY = Symbol.for("@next/request-context");

test("the copy is kept awake until the connections are closed, once, after the last query", async () => {
  const kept: Promise<unknown>[] = [];
  const g = globalThis as unknown as Record<symbol, unknown>;
  g[KEY] = { get: () => ({ waitUntil: (p: Promise<unknown>) => kept.push(p) }) };
  try {
    let releases = 0, closed = false;
    const track = releaseWhenIdle(async () => { releases++; await wait(20); closed = true; }, { idleMs: 30 });
    await Promise.all([track(() => wait(60)), track(() => wait(5))]); // a slow query isn't cut off by a fast one ending
    assert.equal(releases, 0);
    await wait(5);
    assert.equal(await track(async () => "row"), "row"); // back within the idle time: same round
    assert.equal(releases, 0);
    await Promise.all(kept);
    assert.equal(closed, true);
    assert.equal(releases, 1);
    await track(async () => 1); // the next request starts a new round
    await kept.at(-1);
    assert.equal(releases, 2);
  } finally { delete g[KEY]; }
});

test("a failed query still releases, and its error comes through", async () => {
  let releases = 0;
  const track = releaseWhenIdle(async () => { releases++; }, { idleMs: 5 });
  await assert.rejects(track(async () => { throw new Error("bad query"); }), /bad query/);
  await wait(20);
  assert.equal(releases, 1);
});

test("oneAtATime: queries arriving during a disconnect start after it, then get a disconnect of their own", async () => {
  const log: string[] = [];
  let begun = () => {};
  const started = new Promise<void>((r) => { begun = r; });
  const track = releaseWhenIdle(async () => { log.push("disconnect"); begun(); await wait(30); log.push("disconnected"); }, { idleMs: 5, oneAtATime: true });
  await track(async () => log.push("first"));
  await started;
  await Promise.all([track(async () => log.push("late")), track(async () => log.push("late"))]);
  assert.deepEqual(log, ["first", "disconnect", "disconnected", "late", "late"]);
  await wait(60);
  assert.deepEqual(log.slice(5), ["disconnect", "disconnected"]);
});

test("without oneAtATime a transaction's next step isn't held up by a release waiting for that transaction", async () => {
  let finishTx = () => {};
  const tx = new Promise<void>((r) => { finishTx = r; });
  const track = releaseWhenIdle(() => tx, { idleMs: 5 });
  await track(async () => 1);
  await wait(20); // the release is now waiting for the transaction
  assert.equal(await track(async () => "next step"), "next step");
  finishTx();
});

const FULL = "(EMAXCONN) max client connections reached, limit: 200";
const fakePool = (errors: string[]) => {
  const state = { calls: 0 };
  const client = { release() {} };
  const pool = { connect: async () => { const m = errors[state.calls++]; if (m) throw new Error(m); return client; } } as unknown as Pool;
  return { pool: retryWhenFull(pool, [1, 1, 1]), state, client };
};

test("pooler full for a moment: asks again and connects (promise and callback forms)", async () => {
  const a = fakePool([FULL, FULL]);
  assert.equal(await a.pool.connect(), a.client as never);
  assert.equal(a.state.calls, 3);
  const b = fakePool([FULL]);
  assert.equal(await new Promise((ok, no) => b.pool.connect((e, c) => (e ? no(e) : ok(c)))), b.client);
});

test("pooler stays full: gives up with the real error; other errors aren't retried", async () => {
  const a = fakePool(Array(10).fill(FULL));
  await assert.rejects(a.pool.connect(), /EMAXCONN/);
  assert.equal(a.state.calls, 4);
  const b = fakePool(["password authentication failed"]);
  await assert.rejects(b.pool.connect(), /password/);
  assert.equal(b.state.calls, 1);
  assert.equal(isConnectionLimit(undefined), false);
});
