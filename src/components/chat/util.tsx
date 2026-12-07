/**
 * Small helpers shared by the Messages screens. Times are always Arizona time (Ryze's time zone, no daylight saving),
 * not the device's: these lines are first drawn on the server, which runs on UTC, and then again on the phone, and the two
 * must match or React throws away the page and redraws it (React error #418, seen on every Messages screen with an
 * Arizona phone in the launch check, 2026-12-07).
 */
const TZ = "America/Phoenix";
const dayKey = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ });
const yearOf = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, year: "numeric" });
/** Same calendar day in Arizona. */
export const sameDay = (a: string | Date, b: string | Date) => dayKey(new Date(a)) === dayKey(new Date(b));
export const shortTime = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (dayKey(d) === dayKey(now)) return d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" });
  return d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", ...(yearOf(d) !== yearOf(now) ? { year: "2-digit" } : {}) });
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const dayLabel = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", ...(yearOf(d) !== yearOf(now) ? { year: "numeric" } : {}) });
};
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const COLORS = ["#7c3aed", "#0891b2", "#059669", "#d97706", "#db2777", "#2563eb", "#65a30d", "#dc2626", "#9333ea", "#0d9488"];
export const colorFor = (id: string) => COLORS[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];

export function Avatar({ id, name, size = 36, channel }: { id: string; name: string; size?: number; channel?: boolean }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38, background: channel ? "#334155" : colorFor(id) }}>
      {channel ? "#" : initials(name)}
    </span>
  );
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const ct = r.headers.get("content-type") ?? "";
  if (!ct.includes("json")) throw new Error(r.status === 401 || r.redirected ? "Please sign in again." : "Couldn't reach RyzeOS. Check your connection.");
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong."), { status: r.status });
  return j as T;
}
