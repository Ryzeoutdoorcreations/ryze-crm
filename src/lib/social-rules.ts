/**
 * Instagram's rules for a post, shared by the Social calendar's form (in the browser) and the server.
 * From Instagram's publishing docs (2026): captions up to 2,200 characters, 30 hashtags and 20 @mentions;
 * carousels 2 to 10 items; feed photos between 4:5 (tall) and 1.91:1 (wide), JPEG only; Reels 3 seconds to 15 minutes;
 * Story videos up to 60 seconds.
 */
import type { PermissionMap } from "./permissions";
import { can } from "./permissions";

export const POST_TYPES = { feed: "Post", reel: "Reel", story: "Story" } as const;
export type PostType = keyof typeof POST_TYPES;
export const isPostType = (t: unknown): t is PostType => typeof t === "string" && t in POST_TYPES;

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft", scheduled: "Scheduled", publishing: "Posting…", published: "Posted", failed: "Didn't post",
};
export const STATUS_DOT: Record<string, string> = {
  draft: "bg-slate-300", scheduled: "bg-violet-500", publishing: "bg-amber-400", published: "bg-green-500", failed: "bg-red-500",
};

export const MAX_CAPTION = 2200, MAX_HASHTAGS = 30, MAX_MENTIONS = 20, MAX_CAROUSEL = 10;
/** Feed photos are cropped into this range (width ÷ height). */
export const MIN_RATIO = 4 / 5, MAX_RATIO = 1.91;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export const hashtagCount = (s: string) => (s.match(/(^|\s)#[^\s#]+/g) ?? []).length;
export const mentionCount = (s: string) => (s.match(/(^|\s)@[\w.]+/g) ?? []).length;

export type MediaInfo = { kind: "photo" | "video"; durationS?: number | null; sizeBytes?: number | null };

/** What's wrong with this post for Instagram, or "" if it's fine. */
export function postProblem(type: PostType, caption: string, media: MediaInfo[]): string {
  if (caption.length > MAX_CAPTION) return `The caption is ${caption.length} characters. Instagram allows ${MAX_CAPTION}.`;
  if (hashtagCount(caption) > MAX_HASHTAGS) return `Instagram allows ${MAX_HASHTAGS} hashtags. This caption has ${hashtagCount(caption)}.`;
  if (mentionCount(caption) > MAX_MENTIONS) return `Instagram allows ${MAX_MENTIONS} @mentions. This caption has ${mentionCount(caption)}.`;
  if (!media.length) return "Add a photo or video.";
  if (media.some((m) => m.kind === "video" && (m.sizeBytes ?? 0) > MAX_VIDEO_BYTES)) return "That video is bigger than 300 MB. Trim it or export it smaller.";
  if (type === "feed" && media.length > MAX_CAROUSEL) return `A post can have up to ${MAX_CAROUSEL} photos or videos.`;
  if (type === "reel") {
    if (media.length !== 1 || media[0].kind !== "video") return "A Reel is one video.";
    const d = media[0].durationS;
    if (d && d < 3) return "Reels must be at least 3 seconds long.";
    if (d && d > 15 * 60) return "Reels can be up to 15 minutes long.";
  }
  if (type === "story") {
    if (media.length !== 1) return "A Story is one photo or one video. Make a Story for each one.";
    if (media[0].kind === "video" && (media[0].durationS ?? 0) > 60) return "Story videos can be up to 60 seconds.";
  }
  return "";
}

/** Who sees the Social calendar: anyone with Marketing (Owner, Admin, Marketing Manager; Sales Managers can look). */
export const canSeeSocial = (p: PermissionMap) => can(p, "marketing");
/** Who adds, changes and posts, and connects the Instagram account: Marketing Edit. */
export const canEditSocial = (p: PermissionMap) => can(p, "marketing", "edit");

// Arizona has no daylight saving time, so its clock is always UTC−7.
const AZ_OFFSET = "-07:00";
/** "2026-12-05" + "09:30" in Arizona → the moment. */
export const azDate = (day: string, time: string) => new Date(`${day}T${time}:00${AZ_OFFSET}`);
/** The Arizona calendar day of a moment, "2026-12-05". */
export const azDay = (d: Date) => new Date(d.getTime() - 7 * 3_600_000).toISOString().slice(0, 10);
/** The Arizona clock time of a moment, "09:30". */
export const azTime = (d: Date) => new Date(d.getTime() - 7 * 3_600_000).toISOString().slice(11, 16);
