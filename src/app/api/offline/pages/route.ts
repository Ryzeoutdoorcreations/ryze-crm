/**
 * The screens to keep on this person's phone for when there's no signal: home, today's schedule, and every customer
 * (overview, notes, photos) and their latest drawings for their appointments today and tomorrow. Crews get My jobs.
 * The phone's service worker (public/sw.js) fetches and stores them every so often while there's signal.
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { myAppointments } from "@/lib/scope";
import { addDays, azMidnight, ymd } from "@/lib/day-map";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", hour: "numeric", minute: "2-digit" });

export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const today = ymd(new Date());
  const pages: { url: string; label: string }[] = [{ url: "/", label: "Home" }];
  if (can(s.perms, "scheduling")) pages.push({ url: "/schedule", label: "Schedule (today)" });

  if (can(s.perms, "customers")) {
    const appts = await db.appointment.findMany({
      where: { ...myAppointments(s.user.id), status: { not: "cancelled" }, startAt: { gte: azMidnight(today), lt: azMidnight(addDays(today, 2)) } },
      orderBy: { startAt: "asc" }, take: 12,
      select: { startAt: true, customer: { select: { id: true, displayName: true, siteDrawings: can(s.perms, "quotes") ? { orderBy: { updatedAt: "desc" }, take: 3, select: { id: true, name: true } } : false } } },
    });
    const seen = new Set<string>();
    for (const a of appts) {
      const c = a.customer;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const who = `${c.displayName} · ${time(a.startAt)}`;
      pages.push({ url: `/customers/${c.id}`, label: who }, { url: `/customers/${c.id}?tab=notes`, label: `${c.displayName}: notes` },
        { url: `/customers/${c.id}?tab=photos`, label: `${c.displayName}: photos` });
      for (const d of ("siteDrawings" in c && Array.isArray(c.siteDrawings) ? c.siteDrawings : []) as { id: string; name: string }[]) pages.push({ url: `/drawings/${d.id}`, label: `${c.displayName}: ${d.name}` });
    }
  }
  if (can(s.perms, "projects") && (await db.crewMember.count({ where: { userId: s.user.id } }))) pages.push({ url: "/crew", label: "My jobs" });
  return Response.json({ pages: pages.slice(0, 40) }, { headers: { "cache-control": "no-store" } });
}
