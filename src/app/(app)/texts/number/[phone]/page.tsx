import Link from "next/link";
import { phone as fmtPhone } from "@/lib/format";
import { db } from "@/lib/db";
import { numberTexts, makeLeadFromNumberAction, attachNumberAction } from "../../actions";

export const dynamic = "force-dynamic";

/** Texts from a number RyzeOS doesn't know: read them, then make a lead or attach them to a customer. */
export default async function NumberTextsPage({ params, searchParams }: { params: Promise<{ phone: string }>; searchParams: Promise<{ error?: string }> }) {
  const phone = decodeURIComponent((await params).phone);
  const sp = await searchParams;
  const rows = await numberTexts(phone); // checks access
  const sources = await db.leadSource.findMany({ where: { active: true }, select: { name: true }, orderBy: { name: "asc" } }).catch(() => []);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/texts" className="text-sm text-violet-700">‹ Texts</Link>
        <h1 className="flex-1 text-xl font-bold">Unknown number · {fmtPhone(phone)}</h1>
        <a href={`tel:${phone}`} className="rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700">Call</a>
      </div>
      <ul className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">{rows.map((m) => (
        <li key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : ""}`}>
          <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-[15px] ${m.direction === "out" ? "bg-violet-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
            {m.media.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="block underline">Picture</a>)}
            <p className="whitespace-pre-wrap">{m.body}</p>
            <p className="mt-0.5 text-[11px] opacity-60">{new Date(m.at).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
          </div></li>))}
        {!rows.length && <li className="text-sm text-slate-500">No texts from this number.</li>}
      </ul>
      {sp.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{sp.error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <form action={makeLeadFromNumberAction} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Make a new lead</h2>
          <input type="hidden" name="phone" value={phone} />
          <input name="name" placeholder="Their name" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
          <select name="source" defaultValue="" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base">
            <option value="">Lead source: Text</option>{sources.map((x) => <option key={x.name}>{x.name}</option>)}</select>
          <button className="w-full rounded-lg bg-violet-700 py-2 text-sm font-semibold text-white">Add lead</button>
        </form>
        <form action={attachNumberAction} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">It&apos;s an existing customer</h2>
          <input type="hidden" name="phone" value={phone} />
          <input name="q" placeholder="Customer name, phone or email" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
          <button className="w-full rounded-lg border border-slate-300 py-2 text-sm font-semibold">Attach texts</button>
          <p className="text-xs text-slate-500">Their texts move onto that customer&apos;s page. Update the customer&apos;s phone if this is their new number.</p>
        </form>
      </div>
    </div>
  );
}
