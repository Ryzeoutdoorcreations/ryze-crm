import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { igConnection } from "@/lib/instagram";
import { canSeeGallery } from "@/lib/gallery-access";
import { azDay, azTime, canEditSocial, canSeeSocial, isPostType, POST_TYPES, STATUS_DOT, STATUS_LABELS } from "@/lib/social-rules";
import { SocialPostForm } from "@/components/social/post-form";
import { PostActions } from "@/components/social/post-actions";

export const metadata = { title: "Instagram post" };
export const dynamic = "force-dynamic";

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function SocialPostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeSocial(s.perms)) redirect("/?denied=marketing");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.socialPost.findUnique({ where: { id }, include: { media: { orderBy: { order: "asc" }, select: { id: true, kind: true, durationS: true, sizeBytes: true } } } });
  if (!p) notFound();
  const people = await db.user.findMany({ where: { id: { in: [p.createdById, p.updatedById].filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const by = people.find((u) => u.id === p.createdById)?.name;
  const edit = canEditSocial(s.perms);
  const editable = edit && ["draft", "scheduled", "failed"].includes(p.status);
  const connected = !!(await igConnection());
  const type = isPostType(p.type) ? p.type : "feed";

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/social?d=${azDay(p.scheduledAt)}`} className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-sm font-medium text-violet-700"><span className="text-lg leading-none">‹</span> Social</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Instagram {POST_TYPES[type].toLowerCase()}</h1>
        <p className="flex items-center gap-1.5 text-sm text-slate-600">
          <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[p.status]}`} />
          <b>{STATUS_LABELS[p.status] ?? p.status}</b>
          <span>· {p.status === "published" && p.publishedAt ? when(p.publishedAt) : when(p.scheduledAt)}</span>
        </p>
        {by && <p className="text-xs text-slate-500">Added by {by}</p>}
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {p.status === "failed" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><b>This post didn&apos;t go out.</b> {p.error}</p>}
      {p.status === "scheduled" && p.error && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{p.error} RyzeOS tries again in a few minutes.</p>}
      {p.status === "publishing" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Instagram is processing this post. Videos can take a few minutes. It can&apos;t be changed while it goes up.</p>}
      {p.permalink && <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-block rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white">View on Instagram ↗</a>}

      {editable ? (
        <SocialPostForm connected={connected} canGallery={canSeeGallery(s.perms)} defaultDay={azDay(p.scheduledAt)} defaultTime={azTime(p.scheduledAt)}
          post={{ id: p.id, type, caption: p.caption, day: azDay(p.scheduledAt), time: azTime(p.scheduledAt), status: p.status,
            items: p.media.map((m) => ({ key: m.id, mediaId: m.id, kind: m.kind as "photo" | "video", preview: `/api/social/media/${m.id}?thumb=1`, durationS: m.durationS, sizeBytes: m.sizeBytes })) }} />
      ) : (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex gap-2 overflow-x-auto">
            {p.media.map((m) => m.kind === "video"
              ? <video key={m.id} src={`/api/social/media/${m.id}`} poster={`/api/social/media/${m.id}?thumb=1`} controls playsInline preload="none" className="h-64 shrink-0 rounded-xl bg-black" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img key={m.id} src={`/api/social/media/${m.id}`} alt="" className="h-64 shrink-0 rounded-xl object-cover" />)}
          </div>
          <p className="whitespace-pre-wrap text-sm text-slate-800">{p.caption || <i className="text-slate-400">No caption</i>}</p>
        </section>
      )}
      {edit && <PostActions id={p.id} status={p.status} connected={connected} />}
    </div>
  );
}
