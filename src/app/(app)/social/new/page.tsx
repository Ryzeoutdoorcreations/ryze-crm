import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { igConnection } from "@/lib/instagram";
import { canSeeGallery } from "@/lib/gallery-access";
import { azDay, azTime, canEditSocial } from "@/lib/social-rules";
import { SocialPostForm } from "@/components/social/post-form";

export const metadata = { title: "New Instagram post" };

/** The next round half hour, at least 30 minutes from now (Arizona time). */
function nextSlot() {
  const t = new Date(Math.ceil((Date.now() + 30 * 60_000) / (30 * 60_000)) * 30 * 60_000);
  return { day: azDay(t), time: azTime(t) };
}

export default async function NewSocialPostPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditSocial(s.perms)) redirect("/social");
  const { d } = await searchParams;
  const slot = nextSlot();
  const day = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d > slot.day ? d : slot.day;
  const time = day === slot.day ? slot.time : "09:00";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/social?d=${day}`} className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-sm font-medium text-violet-700"><span className="text-lg leading-none">‹</span> Social</Link>
      <h1 className="text-2xl font-bold text-slate-900">New Instagram post</h1>
      <SocialPostForm defaultDay={day} defaultTime={time} connected={!!(await igConnection())} canGallery={canSeeGallery(s.perms)} />
    </div>
  );
}
