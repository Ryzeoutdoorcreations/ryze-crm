import { test } from "node:test";
import assert from "node:assert/strict";
import { isDroppedConnection, retryRead } from "../src/lib/db-retry";
import { cleanRoute, describeError } from "../src/lib/server-errors";

const failing = (times: number, msg: string) => { let n = 0; return { run: async () => { if (n++ < times) throw new Error(msg); return "ok"; }, tries: () => n }; };

test("a lookup is tried again after a dropped connection", async () => {
  const f = failing(2, "Connection terminated unexpectedly");
  assert.equal(await retryRead(f.run, [1, 1]), "ok");
  assert.equal(f.tries(), 3);
});
test("it gives up after the last try, and never repeats other errors", async () => {
  const down = failing(9, "timeout exceeded when trying to connect");
  await assert.rejects(retryRead(down.run, [1, 1]), /timeout exceeded/);
  assert.equal(down.tries(), 3);
  const bad = failing(9, "No Customer found");
  await assert.rejects(retryRead(bad.run, [1, 1]), /No Customer/);
  assert.equal(bad.tries(), 1);
});
test("which errors count as a dropped connection", () => {
  assert.ok(isDroppedConnection(new Error('PostgresError { code: "XX000", message: "Max client connections reached" }')));
  assert.ok(!isDroppedConnection(new Error("canceling statement due to statement timeout")));
  assert.ok(!isDroppedConnection(new Error("Unique constraint failed")));
});
test("a saved error has the code and the screen, not the customer's private link", () => {
  const e = Object.assign(new Error("Boom\n  here"), { digest: "3531561874" });
  const { code, info } = describeError(e, { method: "GET", headers: { "user-agent": "iPad" } }, { routePath: "/q/[token]/page", routeType: "render" });
  assert.equal(code, "3531561874");
  assert.equal(info.route, "/q/[token]");
  assert.equal(info.message, "Boom here");
  assert.equal(cleanRoute("/(app)/customers/[id]"), "/customers/[id]");
  assert.equal(cleanRoute("/(app)/page"), "/");
});
