import { TOPICS } from "@/lib/onyx-knowledge";
import { saveFactAction } from "@/app/(app)/academy/manage/onyx/actions";

type Fact = { id: string; topic: string; question: string; answer: string; keywords: string; source: string; status: string; audience: string; reviewed: boolean };

export function SourceBadge({ source, reviewed }: { source: string; reviewed: boolean }) {
  if (source === "ryze") return <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Ryze standard</span>;
  return reviewed
    ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">General · reviewed</span>
    : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">General · not reviewed</span>;
}

const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";

/** Add or edit one Onyx fact. */
export function FactForm({ fact, missId, question }: { fact?: Fact; missId?: string; question?: string }) {
  return (
    <form action={saveFactAction} className="mt-3 space-y-3">
      {fact && <input type="hidden" name="id" value={fact.id} />}
      {missId && <input type="hidden" name="missId" value={missId} />}
      <label className="block text-sm font-medium text-slate-700">Question a rep would ask
        <input name="question" required defaultValue={fact?.question ?? question} placeholder="e.g. Can turf go over an existing concrete patio?" className={`mt-1 ${field}`} />
      </label>
      <label className="block text-sm font-medium text-slate-700">Answer
        <textarea name="answer" required rows={fact ? 6 : 4} defaultValue={fact?.answer} placeholder="The answer, in a few plain sentences." className={`mt-1 ${field}`} />
      </label>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">Topic
          <select name="topic" defaultValue={fact?.topic ?? "turf"} className={`mt-1 ${field}`}>
            {TOPICS.map((t) => <option key={t.key} value={t.key}>{t.emoji} {t.label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-700">This is
          <select name="source" defaultValue={fact?.source ?? "ryze"} className={`mt-1 ${field}`}>
            <option value="ryze">A Ryze standard (how we do it)</option>
            <option value="general">General industry knowledge</option>
          </select>
        </label>
      </div>
      <details className="rounded-xl bg-slate-50 p-3" open={!!fact}>
        <summary className="cursor-pointer text-sm font-medium text-slate-600">More options</summary>
        <div className="mt-2 space-y-3">
          <label className="block text-sm font-medium text-slate-700">Other words reps might use
            <input name="keywords" defaultValue={fact?.keywords} placeholder="e.g. slab overlay glue down" className={`mt-1 ${field}`} />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Who Onyx tells
              <select name="audience" defaultValue={fact?.audience ?? "everyone"} className={`mt-1 ${field}`}>
                <option value="everyone">Everyone</option>
                <option value="team">Only roles that see customer prices</option>
                <option value="managers">Only roles that see costs</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Onyx uses it
              <select name="status" defaultValue={fact?.status === "draft" ? "live" : fact?.status ?? "live"} className={`mt-1 ${field}`}>
                <option value="live">On</option>
                <option value="off">Off</option>
              </select>
            </label>
          </div>
          {fact && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="reviewed" defaultChecked={fact.reviewed || fact.status === "draft"} className="h-5 w-5" /> I&apos;ve checked this is right</label>}
        </div>
      </details>
      <button className="w-full rounded-xl bg-violet-700 py-3 font-semibold text-white">{fact ? (fact.status === "draft" ? "Keep it" : "Save") : "Teach Onyx"}</button>
    </form>
  );
}
