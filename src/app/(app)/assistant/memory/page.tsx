import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { canSaveForEveryone, memoriesFor, MEMORY_MAX } from "@/lib/ai/memory";
import { addMemoryAction, forgetMemoryAction } from "./actions";

export const metadata = { title: "What Onyx remembers" };

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

/** Everything Onyx remembers for this person, plus the team's standing instructions. Add or delete here, or just tell Onyx. */
export default async function OnyxMemoryPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await requireAccess("ai");
  const sp = await searchParams;
  const { mine, team } = await memoriesFor(s);
  const manager = canSaveForEveryone(s);

  const Row = ({ id, text, meta, canDelete }: { id: string; text: string; meta: string; canDelete: boolean }) => (
    <li className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-slate-900">{text}</p>
        <p className="mt-0.5 text-xs text-slate-500">{meta}</p>
      </div>
      {canDelete && (
        <form action={forgetMemoryAction}>
          <input type="hidden" name="id" value={id} />
          <button className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 active:bg-rose-50" aria-label={`Forget: ${text}`}>Forget</button>
        </form>
      )}
    </li>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-6">
      <Link href="/assistant" className="text-sm text-violet-700">‹ Onyx</Link>
      <header>
        <h1 className="text-2xl font-bold text-slate-900">What Onyx remembers</h1>
        <p className="text-slate-600">Tell Onyx &ldquo;remember…&rdquo; or &ldquo;from now on…&rdquo; in a chat or in voice mode and it saves it here right away. It uses these in every chat. Say &ldquo;forget…&rdquo; or tap Forget to remove one.</p>
      </header>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}

      <form action={addMemoryAction} className="space-y-2 rounded-2xl border border-violet-200 bg-violet-50 p-4">
        <label htmlFor="mem" className="font-semibold text-violet-950">Add something</label>
        <textarea id="mem" name="text" required maxLength={MEMORY_MAX} rows={2} placeholder="e.g. Give me revenue rounded to the nearest thousand."
          className="block w-full rounded-xl border border-violet-300 bg-white px-3 py-2.5 text-base" />
        <div className="flex flex-wrap items-center gap-3">
          {manager && <label className="flex items-center gap-2 text-sm text-violet-950"><input type="checkbox" name="forEveryone" className="h-4 w-4" /> For everyone (every person&apos;s Onyx follows it)</label>}
          <button className="ml-auto rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white">Save</button>
        </div>
      </form>

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Just for you ({mine.length})</h2>
        {mine.length ? <ul className="space-y-2">{mine.map((m) => <Row key={m.id} id={m.id} text={m.text} meta={`Saved ${day(m.createdAt)}`} canDelete />)}</ul>
          : <p className="text-sm text-slate-500">Nothing yet. Try telling Onyx &ldquo;remember that I like short answers.&rdquo;</p>}
      </section>

      {(team.length > 0 || manager) && (
        <section className="space-y-2">
          <h2 className="font-semibold text-slate-900">For everyone ({team.length})</h2>
          <p className="text-sm text-slate-600">Standing instructions from the Owner or an Admin. Every person&apos;s Onyx follows these.</p>
          {team.length ? <ul className="space-y-2">{team.map((m) => <Row key={m.id} id={m.id} text={m.text} meta={`${m.user.name} · ${day(m.createdAt)}`} canDelete={manager} />)}</ul>
            : <p className="text-sm text-slate-500">None yet. Tell Onyx &ldquo;for everyone, …&rdquo; or tick For everyone above.</p>}
        </section>
      )}
    </div>
  );
}
