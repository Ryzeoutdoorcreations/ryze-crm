import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { igStatus } from "@/lib/instagram";
import { postsBetween, type PostCard } from "@/lib/social";
import { azDate, azDay, azTime, canEditSocial, canSeeSocial, POST_TYPES, STATUS_DOT, STATUS_LABELS } from "@/lib/social-rules";

export const metadata = { title: "Social" };
export const dynamic = "force-dynamic";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const shiftMonth = (m: string, by: number) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
const clock = (iso: string) => {
  const [h, m] = azTime(new Date(iso)).split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * Social calendar (David, 2026-12-02): photos and videos scheduled to the business Instagram.
 * A month grid (each day shows its posts' first photo), the chosen day's posts, and what's coming up.
 */
export default async function SocialPage({ searchParams }: { searchParams: Promise<{ m?: string; d?: string; ok?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeSocial(s.perms)) redirect("/?denied=marketing");
  const edit = canEditSocial(s.perms);
  const sp = await searchParams;
  const today = azDay(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? "") ? sp.d! : today;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : day.slice(0, 7);

  // The grid: Sunday on or before the 1st through Saturday on or after the last day.
  const first = new Date(`${month}-01T12:00:00Z`);
  const start = new Date(first); start.setUTCDate(1 - first.getUTCDay());
  const last = new Date(`${shiftMonth(month, 1)}-01T12:00:00Z`); last.setUTCDate(0);
  const end = new Date(last); end.setUTCDate(last.getUTCDate() + (6 - last.getUTCDay()));
  const cells: string[] = [];
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) cells.push(d.toISOString().slice(0, 10));

  const [ig, posts, upcomingAll] = await Promise.all([
    igStatus(),
    postsBetween(azDate(cells[0], "00:00"), azDate(shiftDay(cells[cells.length - 1], 1), "00:00")),
    postsBetween(new Date(), new Date(Date.now() + 60 * 86_400_000)),
  ]);
  const byDay = new Map<string, PostCard[]>();
  for (const p of posts) { const k = azDay(new Date(p.at)); byDay.set(k, [...(byDay.get(k) ?? []), p]); }
  const dayPosts = byDay.get(day) ?? (day.slice(0, 7) === month ? [] : null);
  const upcoming = upcomingAll.filter((p) => p.status !== "published").slice(0, 8);
  const failed = posts.filter((p) => p.status === "failed");
  const href = (q: Record<string, string>) => `/social?${new URLSearchParams(q)}`;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Social</h1>
          <p className="text-sm text-slate-600">Schedule photos and videos to Instagram. RyzeOS posts them at the time you pick.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/social/library" className="rounded-xl border border-violet-200 bg-white px-4 py-2.5 text-sm font-semibold text-violet-800 active:scale-[0.98]">📁 Library</Link>
          {edit && <Link href={`/social/new?d=${day < today ? today : day}`} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white active:scale-[0.98]">+ New post</Link>}
        </div>
      </div>

      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <ConnectionBar ig={ig} edit={edit} />
      {failed.length > 0 && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          {failed.length === 1 ? "1 post" : `${failed.length} posts`} this month didn&apos;t go out. Open {failed.length === 1 ? "it" : "them"} to see why and try again.
        </p>)}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <Link href={href({ m: shiftMonth(month, -1), d: day })} className="rounded-lg px-3 py-2 text-lg text-slate-600 hover:bg-slate-100" aria-label="Previous month">‹</Link>
            <div className="text-center">
              <p className="font-semibold text-slate-900">{monthName(month)}</p>
              {month !== today.slice(0, 7) && <Link href={href({ d: today })} className="text-xs font-medium text-violet-700">Today</Link>}
            </div>
            <Link href={href({ m: shiftMonth(month, 1), d: day })} className="rounded-lg px-3 py-2 text-lg text-slate-600 hover:bg-slate-100" aria-label="Next month">›</Link>
          </div>
          <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
            {WEEKDAYS.map((w, i) => <div key={i} className="pb-1 text-center text-xs font-medium text-slate-400">{w}</div>)}
            {cells.map((c) => {
              const list = byDay.get(c) ?? [];
              const out = c.slice(0, 7) !== month;
              const chosen = c === day;
              return (
                <Link key={c} href={href({ m: month, d: c })} scroll={false}
                  className={`relative flex aspect-square min-w-0 flex-col overflow-hidden rounded-lg border p-0.5 sm:aspect-[4/5] sm:p-1 ${chosen ? "border-violet-600 ring-2 ring-violet-600" : "border-slate-100"} ${out ? "bg-slate-50 text-slate-400" : "bg-white"}`}>
                  <span className={`z-10 self-start rounded-md px-1 text-xs font-semibold ${c === today ? "bg-violet-700 text-white" : list.length ? "bg-white/85 text-slate-900" : ""}`}>{Number(c.slice(8))}</span>
                  {list[0]?.thumbId && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/social/media/${list[0].thumbId}?thumb=1`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />)}
                  {list.length > 0 && (
                    <span className="absolute bottom-0.5 right-0.5 z-10 flex items-center gap-0.5 rounded-full bg-white/90 px-1 py-px text-[10px] font-semibold text-slate-800">
                      {list.slice(0, 3).map((p) => <span key={p.id} className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[p.status]}`} />)}
                      {list.length > 1 && <span>{list.length}</span>}
                    </span>)}
                </Link>);
            })}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-slate-500">
            {(["scheduled", "published", "failed", "draft"] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${STATUS_DOT[k]}`} />{STATUS_LABELS[k]}</span>))}
          </p>
        </section>

        <div className="min-w-0 space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900">{day === today ? "Today" : dayLabel(day)}</h2>
              {edit && day >= today && <Link href={`/social/new?d=${day}`} className="text-sm font-medium text-violet-700">+ Add</Link>}
            </div>
            {dayPosts === null ? <p className="text-sm text-slate-500">Pick a day on the calendar.</p>
              : dayPosts.length ? <PostList posts={dayPosts} />
              : <p className="text-sm text-slate-500">Nothing scheduled{edit && day >= today ? ". Tap + Add to schedule a post for this day." : "."}</p>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-2 font-semibold text-slate-900">Coming up</h2>
            {upcoming.length ? <PostList posts={upcoming} withDay /> : <p className="text-sm text-slate-500">Nothing scheduled yet.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

function shiftDay(d: string, by: number) { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + by); return x.toISOString().slice(0, 10); }

function PostList({ posts, withDay = false }: { posts: PostCard[]; withDay?: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {posts.map((p) => (
        <li key={p.id}>
          <Link href={`/social/${p.id}`} className="flex items-center gap-3 py-2">
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
              {p.thumbId && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/social/media/${p.thumbId}?thumb=1`} alt="" loading="lazy" className="h-full w-full object-cover" />)}
              {p.video && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">▶</span>}
              {p.count > 1 && <span className="absolute right-0.5 top-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{p.count}</span>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[p.status]}`} />
                {withDay && `${new Date(p.at).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" })} · `}{clock(p.at)}
                <span className="font-normal text-slate-500">· {POST_TYPES[p.type as keyof typeof POST_TYPES] ?? p.type}</span>
              </span>
              <span className="block truncate text-sm text-slate-600">{p.caption || <i className="text-slate-400">No caption</i>}</span>
              <span className={`block text-xs ${p.status === "failed" ? "text-red-700" : "text-slate-500"}`}>{STATUS_LABELS[p.status] ?? p.status}{p.status === "failed" && p.error ? `: ${p.error}` : ""}</span>
            </span>
          </Link>
        </li>))}
    </ul>
  );
}

function ConnectionBar({ ig, edit }: { ig: Awaited<ReturnType<typeof igStatus>>; edit: boolean }) {
  if (!ig.connected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span><b>Instagram isn&apos;t connected yet.</b> You can plan posts now; they go out once it&apos;s connected.</span>
        {edit && <Link href="/social/connect" className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">Connect Instagram</Link>}
      </div>);
  }
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${ig.lastError ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-white text-slate-700"}`}>
      <span className="flex min-w-0 items-center gap-2">
        {ig.picture
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={ig.picture} alt="" className="h-7 w-7 rounded-full" />
          : <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-green-500" />}
        <span className="min-w-0">Posting to <b>@{ig.username}</b>{ig.lastError ? <span className="block">{ig.lastError}</span> : null}</span>
      </span>
      {edit && <Link href="/social/connect" className="font-medium text-violet-700">Connection ›</Link>}
    </div>);
}
