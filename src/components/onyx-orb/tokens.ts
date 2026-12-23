/**
 * Onyx orb colors. The five energy colors are read straight off the official logo (public/ryze-logo.png); they are the
 * same family as the app's hero gradient (#0b0b14, #3b0f7a, #c2187a, #22d3ee on Home, proposals and the portal).
 */
export const ORB_COLORS = {
  cyan: "#2eebff", // logo outer ring, upper left
  blue: "#2287f4", // logo "R"
  violet: "#7a35e0", // logo ring blend; app violet-600
  pink: "#f80f89", // logo outer ring, lower right
  indigo: "#4d1aac", // logo shadows
  green: "#73f427", // Ryze green: the lit edge of the grass blades on the logo
  red: "#ef2b3d", // app red-500, slightly deeper so it stays controlled
  obsidian: "#05060a",
} as const;

export const ORB_STATES = ["idle", "listening", "thinking", "speaking", "executing", "complete", "error"] as const;
export type OrbState = (typeof ORB_STATES)[number];

/** Complete and Error play once and then settle back to idle on their own. */
export const ORB_ONE_SHOT: Partial<Record<OrbState, number>> = { complete: 2.6, error: 3 };

export const ORB_QUALITIES = ["high", "balanced", "light"] as const;
export type OrbQuality = (typeof ORB_QUALITIES)[number];
/** "auto" starts from what the device looks capable of and steps down if frames run slow. */
export type OrbQualitySetting = OrbQuality | "auto";
