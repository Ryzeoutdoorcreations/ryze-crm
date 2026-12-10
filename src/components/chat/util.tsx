/**
 * Small helpers shared by the Messages screens. Times are always Arizona time (Ryze's time zone, no daylight saving),
 * not the device's: these lines are first drawn on the server, which runs on UTC, and then again on the phone, and the two
 * must match or React throws away the page and redraws it (React error #418, seen on every Messages screen with an
 * Arizona phone in the launch check, 2026-12-07).
 */
const TZ = "America/Phoenix";
/**
 * Date formatters are made once and reused: building one is slow on iPhones, and these run for every message on every
 * redraw (smooth Messages pass, 2026-12-10). Day keys are also remembered per timestamp.
 */
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...o });
const F = {
  day: fmt({}), year: fmt({ year: "numeric" }), time: fmt({ hour: "numeric", minute: "2-digit" }), weekday: fmt({ weekday: "short" }),
  monthDay: fmt({ month: "short", day: "numeric" }), monthDayYear: fmt({ month: "short", day: "numeric", year: "2-digit" }),
  long: fmt({ weekday: "long", month: "long", day: "numeric" }), longYear: fmt({ weekday: "long", month: "long", day: "numeric", year: "numeric" }),
};
const keys = new Map<string, string>();
const dayKey = (d: Date) => F.day.format(d);
const dayKeyOf = (v: string | Date) => {
  if (typeof v !== "string") return dayKey(v);
  let k = keys.get(v);
  if (k === undefined) { if (keys.size > 5000) keys.clear(); k = dayKey(new Date(v)); keys.set(v, k); }
  return k;
};
const yearOf = (d: Date) => F.year.format(d);
/** Same calendar day in Arizona. */
export const sameDay = (a: string | Date, b: string | Date) => dayKeyOf(a) === dayKeyOf(b);
export const shortTime = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (dayKeyOf(iso) === dayKey(now)) return F.time.format(d);
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return F.weekday.format(d);
  return (yearOf(d) !== yearOf(now) ? F.monthDayYear : F.monthDay).format(d);
};
export const clock = (iso: string) => F.time.format(new Date(iso));
export const dayLabel = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (dayKeyOf(iso) === dayKey(now)) return "Today";
  if (dayKeyOf(iso) === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return (yearOf(d) !== yearOf(now) ? F.longYear : F.long).format(d);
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
