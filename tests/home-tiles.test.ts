import test from "node:test";
import assert from "node:assert/strict";
import { moveTile, orderTiles } from "../src/lib/home-tiles";

const tiles = ["/a", "/b", "/c", "/d"].map((href) => ({ href }));
const order = (saved: string[]) => orderTiles(tiles, saved).map((t) => t.href);

test("no saved order keeps the standard order", () => assert.deepEqual(order([]), ["/a", "/b", "/c", "/d"]));
test("a saved order is used as is", () => assert.deepEqual(order(["/d", "/b", "/a", "/c"]), ["/d", "/b", "/a", "/c"]));
test("a new screen sits after the tile it normally follows", () => assert.deepEqual(order(["/d", "/b", "/a"]), ["/d", "/b", "/c", "/a"]));
test("a new first screen goes first, and several new ones stay together", () => {
  assert.deepEqual(order(["/d", "/c", "/b"]), ["/a", "/d", "/c", "/b"]);
  assert.deepEqual(order(["/d", "/a"]), ["/d", "/a", "/b", "/c"]);
});
test("screens they can't open any more and repeats are skipped", () => assert.deepEqual(order(["/gone", "/b", "/b", "/a", "/c", "/d"]), ["/b", "/a", "/c", "/d"]));
test("moving a tile", () => {
  assert.deepEqual(moveTile(["/a", "/b", "/c"], "/c", 0), ["/c", "/a", "/b"]);
  assert.deepEqual(moveTile(["/a", "/b", "/c"], "/a", 2), ["/b", "/c", "/a"]);
  assert.deepEqual(moveTile(["/a", "/b", "/c"], "/b", 99), ["/a", "/c", "/b"]);
});
