import Link from "next/link";
import { db } from "@/lib/db";
import { celebrationsOn, sampleCard } from "@/lib/sale-celebration";
import { repPhotoUrl } from "@/lib/rep-profile";
import { SALE_CHANNEL } from "@/lib/sale-card";
import { SaleCardView } from "@/components/chat/sale-card";
import { requireCelebrationsAdmin, saveCelebrationsAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function CelebrationsSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const session = await requireCelebrationsAdmin();
  const sp = await searchParams;
  const [on, me, channel] = await Promise.all([celebrationsOn(), db.user.findUnique({ where: { id: session.user.id }, select: { id: true, photoAt: true } }),
    db.chatChannel.findFirst({ where: { kind: "channel", name: SALE_CHANNEL, archivedAt: null }, select: { id: true, _count: { select: { members: true, messages: true } } } })]);

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Sale celebrations</h1>
        <p className="text-sm text-slate-600">The moment a customer signs a contract, RyzeOS posts a celebration in
          {" "}<b>#{SALE_CHANNEL}</b> in Messages and everyone in the channel gets a notification. It shows the rep, the customer, revenue sold,
          the discount given and how they&apos;re paying. The install date fills in on the same card when the rep picks it.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}

      <form action={saveCelebrationsAction} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center justify-between gap-3">
          <span><span className="block font-semibold text-slate-900">Celebrate every signed contract</span>
            <span className="block text-xs text-slate-500">Off = nothing is posted. Cards already posted stay.</span></span>
          <input type="checkbox" name="enabled" defaultChecked={on} className="h-6 w-6 accent-violet-700" />
        </label>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white">Save</button>
      </form>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Who sees it</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Everyone on the team <b>except Field Crew and event staff</b>, so subcontractors never see revenue. New people are added at the next sale.</li>
          <li>Want a crew lead or ambassador in it? Open the channel, tap ⓘ and add them.</li>
          <li>Only revenue and discount are shown. Never cost, margin or commission.</li>
          <li>Test customers are skipped. Each contract posts once; if it&apos;s voided, the card shows <b>Cancelled</b>.</li>
        </ul>
        <p className="text-sm text-slate-600">
          {channel ? <>#{SALE_CHANNEL} has {channel._count.members} {channel._count.members === 1 ? "person" : "people"} and {channel._count.messages} {channel._count.messages === 1 ? "post" : "posts"}. <Link href={`/messages/${channel.id}`} className="font-medium text-violet-700 underline">Open the channel</Link></>
            : <>The channel is made automatically with the first signed contract.</>}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="px-1 text-sm font-semibold text-slate-500">Preview (made-up sale)</h2>
        <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
          <SaleCardView card={sampleCard(session.user.name, session.user.id, me ? repPhotoUrl(me, false) : null)} id="sample" at={new Date().toISOString()} burst />
        </div>
      </section>
    </div>
  );
}
