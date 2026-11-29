/** Small helpers shared by the Messages screens (run in the browser, so times are the phone's own time zone). */
export const shortTime = (iso: string) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "2-digit" } : {}) });
};
export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const dayLabel = (iso: string) => {
  const d = new Date(iso), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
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
