"use client";
import { useState } from "react";
import { STORY_VIDEO_MAX } from "@/lib/story-video";

/** Video picker that says right away when the file is too big to text (a phone video is far past what one save can carry). */
export function StoryVideoInput() {
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <input type="file" name="video" accept="video/mp4" aria-label="Company story video" className="block w-full text-sm"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const big = !!f && f.size > STORY_VIDEO_MAX;
          setErr(big ? `That video is ${(f.size / 1_000_000).toFixed(1)} MB. It has to be under ${STORY_VIDEO_MAX / 1_000_000} MB (about 20 to 30 seconds) or phone carriers won't deliver it.` : null);
          if (big) e.target.value = "";
        }} />
      {err && <p className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}
