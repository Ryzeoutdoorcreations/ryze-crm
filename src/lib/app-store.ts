import "server-only";
import { getSetting } from "@/lib/settings";

/** The RyzeOS app on the App Store (Apple ID 6841227009, bundle net.ryzeos.app). */
export const APP_STORE_ID = "6841227009";
export const APP_STORE_URL = `https://apps.apple.com/app/ryzeos/id${APP_STORE_ID}`;

/**
 * The version people can download from the App Store right now. Apple's lookup only shows a version once it is
 * released (Ready for Distribution), so a build still in review or TestFlight never triggers the update popup.
 * Cached for an hour; null when Apple can't be reached.
 */
export async function appStoreVersion(): Promise<string | null> {
  for (const q of [`id=${APP_STORE_ID}`, "bundleId=net.ryzeos.app"]) {
    try {
      const r = await fetch(`https://itunes.apple.com/lookup?${q}&country=us&t=software`, {
        next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) continue;
      const j = (await r.json()) as { results?: { version?: string }[] };
      const v = j.results?.[0]?.version;
      if (v && /^\d+(\.\d+)*$/.test(v)) return v;
    } catch { /* try the next way, then give up quietly */ }
  }
  return null;
}

/** What the app update popup needs: the newest App Store version, and the oldest version still allowed (Settings > Users). */
export async function appVersionInfo() {
  const [latest, min] = await Promise.all([appStoreVersion(), getSetting("app.minVersion")]);
  return { latest, min: min.trim() || null, url: APP_STORE_URL };
}
