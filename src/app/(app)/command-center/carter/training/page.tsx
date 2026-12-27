import Link from "next/link";
import { CARD_LIMITS, trainingCards, type TrainingCard } from "@/lib/carter/training";
import { requireCommandCenter } from "@/lib/command-center/access";
import { deleteCardAction, saveCardAction } from "./actions";
import { Practice } from "./practice";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Carter's training (David 2026-12-27): what customers say and how he handles it. Owner only. */
export default async function CarterTrainingPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  await requireCommandCenter();
  const [sp, cards] = await Promise.all([searchParams, trainingCards()]);
  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center/carter" className="text-sm text-violet-700">‹ Carter</Link>
        <h1 className="text-2xl font-bold text-slate-900">Carter&apos;s training</h1>
        <p className="text-sm text-slate-600">His job: find out why they didn&apos;t sign, then get a manager or senior rep back out to the house. He keeps at it until they agree, clearly say no or text STOP. He reads these before every text and puts them in his own words.</p>
      </header>
      {sp.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.error}</p>}
      {sp.done && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{sp.done}</p>}
      <Practice />
      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Questions and objections ({cards.length})</h2>
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {cards.map((c) => <Card key={c.id} card={c} />)}
          <Card card={{ id: "", when: "", how: "" }} />
        </div>
      </section>
      <p className="text-xs text-slate-500">Always true, whatever is written here: he never offers a discount or gives a price, rate or date, never says he&apos;s a person, and stops at a clear no. Product questions are answered from Teach Onyx in Ryze Academy.</p>
    </div>
  );
}

function Card({ card }: { card: TrainingCard }) {
  return (
    <details className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
        {card.id ? card.when : <span className="text-violet-700">+ Add one</span>}
        <span aria-hidden className="text-slate-400 transition-transform group-open:rotate-90">›</span>
      </summary>
      <form action={saveCardAction} className="space-y-3 px-4 pb-4">
        <input type="hidden" name="id" value={card.id} />
        <label className="block text-sm text-slate-700">When a customer says
          <input name="when" required maxLength={CARD_LIMITS.when} defaultValue={card.when} className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base" />
        </label>
        <label className="block text-sm text-slate-700">How Carter handles it
          <textarea name="how" required maxLength={CARD_LIMITS.how} defaultValue={card.how} rows={6} className="mt-1 block w-full rounded-lg border border-slate-300 p-3 text-base" />
        </label>
        <div className="flex gap-2">
          <button className="min-h-11 flex-1 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white">Save</button>
          {card.id && <button formAction={deleteCardAction} formNoValidate className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium text-red-700">Delete</button>}
        </div>
      </form>
    </details>
  );
}
