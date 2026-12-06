import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { igConnection } from "@/lib/instagram";
import { canSeeGallery } from "@/lib/gallery-access";
import { azDay, azTime, canEditSocial } from "@/lib/social-rules";
import { SocialPostForm, type FormItem } from "@/components/social/post-form";
import { db } from "@/lib/db";

export const metadata = { title: "New Instagram post" };

/** The next round half hour, at least 30 minutes from now (Arizona time). */
function nextSlot() {
  const t = new Date(Math.ceil((Date.now() + 30 * 60_000) / (30 * 60_000)) * 30 * 60_000);
  return { day: azDay(t), time: azTime(t) };
}

export default async function NewSocialPostPage({ searchParams }: { searchParams: Promise<{ d?: string; lib?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditSocial(s.perms)) redirect("/social");
  const { d, lib } = await searchParams;
  // "Use in a post" / "Make a post" from the Library: start with those files.
  const libIds = (lib ?? "").split(",").filter((x) => /^[a-z0-9]{10,40}$/i.test(x)).slice(0, 10);
  const libRows = libIds.length ? await db.socialMedia.findMany({ where: { id: { in: libIds }, library: true }, select: { id: true, kind: true, durationS: true, sizeBytes: true, chunks: true, createdAt: true } }) : [];
  const initialItems: FormItem[] = libIds.map((id) => libRows.find((r) => r.id === id)).filter((r) => !!r && (r.kind !== "video" || r.chunks > 0))
    .map((r) => ({ key: `l-${r!.id}`, kind: r!.kind === "video" ? "video" as const : "photo" as const, preview: `/api/social/media/${r!.id}?thumb=1&v=${r!.createdAt.getTime()}`, libraryId: r!.id, durationS: r!.durationS, sizeBytes: r!.sizeBytes }));
  const slot = nextSlot();
  const day = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d > slot.day ? d : slot.day;
  const time = day === slot.day ? slot.time : "09:00";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/social?d=${day}`} className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-sm font-medium text-violet-700"><span className="text-lg leading-none">‹</span> Social</Link>
      <h1 className="text-2xl font-bold text-slate-900">New Instagram post</h1>
      <SocialPostForm defaultDay={day} defaultTime={time} connected={!!(await igConnection())} canGallery={canSeeGallery(s.perms)} initialItems={initialItems} />
    </div>
  );
}
