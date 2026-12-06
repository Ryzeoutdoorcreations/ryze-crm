import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy } from "@/lib/academy-server";
import { ensureOnyxKnowledge, searchKnowledge, TOPICS, topicLabel } from "@/lib/onyx-knowledge";
import { FactForm, SourceBadge } from "@/components/onyx/fact-form";
import { dismissMissAction, dropAllDraftsAction, keepAllDraftsAction, reviewFactAction } from "./actions";

const FILTERS = [
  { key: "all", label: "All" }, { key: "review", label: "Not reviewed" }, { key: "ryze", label: "Ryze standards" },
  { key: "general", label: "General" }, { key: "off", label: "Off" },
] as const;

/** Owner/Admin: what Onyx knows, what reps asked that it couldn't answer, and ways to teach it more. */
export default async function TeachOnyxPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; q?: string; f?: string; teach?: string; miss?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  await ensureOnyxKnowledge();
  const sp = await searchParams;
  const filter = FILTERS.find((x) => x.key === sp.f)?.key ?? "all";
  const [facts, drafts, misses, hits] = await Promise.all([
    db.onyxFact.findMany({ where: { status: { not: "draft" } }, orderBy: [{ topic: "asc" }, { question: "asc" }] }),
    db.onyxFact.findMany({ where: { status: "draft" }, orderBy: { createdAt: "asc" } }),
    db.onyxMiss.findMany({ where: { resolved: false }, orderBy: { createdAt: "desc" }, take: 25 }),
    sp.q ? searchKnowledge(s, sp.q, 5) : Promise.resolve(null),
  ]);
  const shown = facts.filter((f) => filter === "all" || (filter === "review" ? !f.reviewed && f.status === "live" : filter === "off" ? f.status === "off" : f.source === filter));
  const notReviewed = facts.filter((f) => !f.reviewed && f.status === "live").length;
  const ret = `/academy/manage/onyx?f=${filter}`;
  const teachQ = sp.teach ?? (sp.miss ? misses.find((m) => m.id === sp.miss)?.question : undefined);

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6">
      <Link href="/academy/manage" className="text-sm text-violet-700">‹ Manage courses</Link>
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Teach Onyx</h1>
        <p className="text-slate-600">Reps ask Onyx about turf, pavers, gravel and the industry. It answers from Ryze Academy lessons first, then these facts. <b>Ryze standards</b> win; <b>General</b> facts are industry background Onyx calls general.</p>
      </header>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-3"><span className="block text-2xl font-bold text-slate-900">{facts.filter((f) => f.status === "live").length}</span><span className="text-xs text-slate-600">facts Onyx uses</span></div>
        <Link href="/academy/manage/onyx?f=review" className="rounded-2xl border border-amber-300 bg-amber-50 p-3"><span className="block text-2xl font-bold text-amber-900">{notReviewed}</span><span className="text-xs text-amber-900">not reviewed ›</span></Link>
        <a href="#misses" className="rounded-2xl border border-rose-200 bg-rose-50 p-3"><span className="block text-2xl font-bold text-rose-900">{misses.length}</span><span className="text-xs text-rose-900">couldn&apos;t answer ›</span></a>
      </div>

      {/* Try it */}
      <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
        <h2 className="font-semibold text-violet-950">Test a question</h2>
        <p className="text-sm text-violet-900">Ask like a rep would. You&apos;ll see what Onyx looks at to answer.</p>
        <form className="mt-2 flex gap-2">
          <input type="hidden" name="f" value={filter} />
          <input name="q" defaultValue={sp.q} placeholder="e.g. how hot does turf get" className="min-w-0 flex-1 rounded-xl border border-violet-300 bg-white px-3 py-2.5 text-base" />
          <button className="shrink-0 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white">Test</button>
        </form>
        {hits && (
          <ol className="mt-3 space-y-2">
            {hits.length === 0 && <li className="rounded-xl bg-white p-3 text-sm text-slate-700">Nothing matches. Onyx would say it doesn&apos;t know. <Link href={`/academy/manage/onyx?teach=${encodeURIComponent(sp.q ?? "")}#add`} className="font-semibold text-violet-700">Teach it the answer ›</Link></li>}
            {hits.map((h) => (
              <li key={h.id} className="rounded-xl bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  {h.kind === "lesson" ? <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Academy lesson</span> : <SourceBadge source={h.source} reviewed={h.reviewed} />}
                  <Link href={h.kind === "lesson" ? `/academy/lesson/${h.id}` : `/academy/manage/onyx/${h.id}`} className="font-medium text-slate-900 underline-offset-2 hover:underline">{h.title}</Link>
                </div>
                <p className="mt-1 line-clamp-3 text-slate-600">{(h.kind === "lesson" && h.text.startsWith(h.title) ? h.text.slice(h.title.length) : h.text).replace(/\*\*/g, "").replace(/\b\d+\.\s*:\s*/g, "")}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Drafts from a document */}
      {drafts.length > 0 && (
        <section id="drafts" className="overflow-hidden rounded-2xl border border-sky-300 bg-white">
          <div className="border-b border-sky-200 bg-sky-50 px-4 py-3">
            <h2 className="font-semibold text-sky-950">From your document: {drafts.length} to check</h2>
            <p className="text-sm text-sky-900">Onyx doesn&apos;t use these yet. Fix anything wrong, then keep them.</p>
            <div className="mt-2 flex gap-2">
              <form action={keepAllDraftsAction}><button className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-semibold text-white">Keep all</button></form>
              <details className="relative">
                <summary className="cursor-pointer list-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">Delete all</summary>
                <form action={dropAllDraftsAction} className="mt-2"><button className="rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white">Yes, delete {drafts.length} drafts</button></form>
              </details>
            </div>
          </div>
          <ul className="divide-y divide-slate-100">
            {drafts.map((d) => (
              <li key={d.id}><Link href={`/academy/manage/onyx/${d.id}`} className="block px-4 py-3">
                <span className="text-xs text-slate-500">{topicLabel(d.topic)}</span>
                <span className="block font-medium text-slate-900">{d.question}</span>
                <span className="line-clamp-2 text-sm text-slate-600">{d.answer}</span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      {/* Teach */}
      <section id="add" className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Teach Onyx something</h2>
          <Link href="/academy/manage/onyx/import" className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">📄 From a document</Link>
        </div>
        <p className="text-sm text-slate-600">Or just tell Onyx in the chat: &quot;Remember that…&quot;.</p>
        <FactForm missId={sp.miss} question={teachQ} />
      </section>

      {/* Couldn't answer */}
      <section id="misses" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="font-semibold text-slate-900">Questions Onyx couldn&apos;t answer</h2>
          <p className="text-sm text-slate-600">What reps asked that Onyx had no Ryze answer for. Teach it the answer once and every rep gets it.</p>
        </div>
        {misses.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">None right now.</p> : (
          <ul className="divide-y divide-slate-100">
            {misses.map((m) => (
              <li key={m.id} className="flex items-center gap-2 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-sm text-slate-800">&ldquo;{m.question}&rdquo;<span className="block text-xs text-slate-500">{m.createdAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" })}</span></span>
                <Link href={`/academy/manage/onyx?miss=${m.id}#add`} className="shrink-0 rounded-xl bg-violet-700 px-3 py-2 text-sm font-semibold text-white">Teach</Link>
                <form action={dismissMissAction}><input type="hidden" name="id" value={m.id} /><button aria-label="Dismiss" className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600">✕</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Everything Onyx knows */}
      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">What Onyx knows</h2>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {FILTERS.map((x) => (
            <Link key={x.key} href={`/academy/manage/onyx?f=${x.key}`} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${filter === x.key ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{x.label}</Link>
          ))}
        </div>
        {TOPICS.map((t) => {
          const list = shown.filter((f) => f.topic === t.key);
          if (!list.length) return null;
          return (
            <details key={t.key} open={filter !== "all"} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-medium text-slate-900"><span aria-hidden>{t.emoji}</span><span className="flex-1">{t.label}</span><span className="text-sm text-slate-500">{list.length}</span></summary>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {list.map((f) => (
                  <li key={f.id} className="flex items-start gap-2 px-4 py-2.5">
                    <Link href={`/academy/manage/onyx/${f.id}`} className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{f.question}</span>
                      <span className="line-clamp-2 text-sm text-slate-600">{f.answer}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">{f.status === "off" ? <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">Off</span> : <SourceBadge source={f.source} reviewed={f.reviewed} />}{f.audience !== "everyone" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{f.audience === "team" ? "Price-seeing roles" : "Managers"}</span>}</span>
                    </Link>
                    {!f.reviewed && f.status === "live" && (
                      <form action={reviewFactAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="ret" value={ret} />
                        <button className="shrink-0 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">✓ Looks right</button></form>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
        {!shown.length && <p className="text-sm text-slate-500">Nothing here.</p>}
      </section>
    </div>
  );
}
