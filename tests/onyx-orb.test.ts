import test from "node:test";
import assert from "node:assert/strict";
import { isPreviewHost } from "../src/lib/preview-host";
import { levelsOf, loudness } from "../src/components/onyx-orb/audio";

test("the orb preview only exists on test copies", () => {
  for (const h of ["localhost:3000", "127.0.0.1", "deploy-preview-388--ryzecrm.netlify.app"]) assert.equal(isPreviewHost(h), true, h);
  for (const h of ["ryzeos.net", "www.ryzeos.net", "ryzecrm.netlify.app", "deploy-preview-1--ryzecrm.netlify.app.evil.com", "", null]) assert.equal(isPreviewHost(h), false, String(h));
});
test("loudness runs from silence to talking up close", () => {
  const tone = (a: number) => Float32Array.from({ length: 1024 }, (_, i) => a * Math.sin(i / 5));
  assert.equal(loudness(tone(0)), 0);
  assert.equal(loudness(tone(0.9)), 1);
  const soft = loudness(tone(0.03)), mid = loudness(tone(0.12));
  assert.ok(soft > 0.2 && soft < mid && mid < 1, `${soft} ${mid}`);
});
test("a voice clip's loudness is read every 20 ms, so the orb can follow it", () => {
  const rate = 8000, clip = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0 : 0.5 * Math.sin(i / 3)));
  const levels = levelsOf(clip, rate);
  assert.equal(levels.length, 50);
  assert.equal(levels[10], 0);
  assert.ok(levels[40] > 0.8);
});
