import { test } from "node:test";
import assert from "node:assert/strict";
import { byteRange, STORY_VIDEO_MAX, storyText, storyVideoProblem } from "../src/lib/story-video";

const mp4 = (size: number, codec = "avc1") => { const b = Buffer.alloc(size); b.write("ftypisom", 4, "latin1"); b.write(codec, 40, "latin1"); return b; };

test("only a small H.264 MP4 can be the company story video", () => {
  assert.equal(storyVideoProblem(mp4(STORY_VIDEO_MAX)), null);
  assert.match(storyVideoProblem(mp4(STORY_VIDEO_MAX + 1))!, /about 1 MB/);
  assert.match(storyVideoProblem(mp4(5000, "hvc1"))!, /H\.264/);
  assert.match(storyVideoProblem(Buffer.from("not a video at all"))!, /MP4/);
  assert.match(storyVideoProblem(Buffer.alloc(0))!, /Pick/);
});

test("the wording uses the customer's first name", () => {
  assert.equal(storyText("Hi {first}!", "Maria Lopez"), "Hi Maria!");
  assert.equal(storyText("Hi {first}!", " "), "Hi there!");
});

test("byte ranges, the way an iPhone asks for a video", () => {
  assert.deepEqual(byteRange("bytes=0-1", 100), { start: 0, end: 1 });
  assert.deepEqual(byteRange("bytes=50-", 100), { start: 50, end: 99 });
  assert.deepEqual(byteRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(byteRange("bytes=90-500", 100), { start: 90, end: 99 });
  assert.equal(byteRange("bytes=100-", 100), "bad");
  assert.equal(byteRange(null, 100), null);
});
