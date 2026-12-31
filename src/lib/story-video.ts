/** Rules for the company story video that goes out inside a text (MMS). No server-only imports: tests use this too. */

/**
 * AT&T and Verizon take about 1 MB in one text from a regular number (HighLevel's published limits, checked 2026-12-31).
 * A bigger video is stored by HighLevel but never reaches the phone, so it's refused when it's loaded.
 */
export const STORY_VIDEO_MAX = 950_000;

/** Why this file can't be texted as a video that plays on every phone, or null when it's fine. */
export function storyVideoProblem(b: Buffer): string | null {
  if (!b.length) return "Pick a video.";
  if (b.subarray(4, 8).toString("latin1") !== "ftyp") return "That isn't an MP4 video.";
  if (b.length > STORY_VIDEO_MAX) return `That video is ${(b.length / 1_000_000).toFixed(1)} MB. Phone carriers only take about 1 MB in a text, so it has to be under ${STORY_VIDEO_MAX / 1_000_000} MB (about 20 to 30 seconds).`;
  if (!b.includes("avc1")) return "That video's format won't play on every phone. Save it as an MP4 with H.264 video.";
  return null;
}

export const storyText = (wording: string, displayName: string) => wording.replaceAll("{first}", displayName.trim().split(/[\s/&]+/)[0] || "there");

/** One "Range: bytes=…" request against a file this size (iPhones only play a video that answers these). null = send it all. */
export function byteRange(header: string | null, size: number): { start: number; end: number } | "bad" | null {
  const r = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!r || (!r[1] && !r[2])) return null;
  const start = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
  const end = r[1] && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
  return start >= size || start > end ? "bad" : { start, end };
}
