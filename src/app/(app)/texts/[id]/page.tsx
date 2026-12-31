import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { phone as fmtPhone } from "@/lib/format";
import { canSendTexts } from "@/lib/customer-texts";
import { textingReady } from "@/lib/texting";
import { textTemplates } from "@/lib/text-templates";
import { storyForCustomer } from "@/lib/text-media";
import { TextConversation } from "@/components/text-conversation";
import { CallButton } from "@/components/call-button";
import { customerTexts } from "../actions";

export const dynamic = "force-dynamic";

/** One customer's text conversation, full screen (from the Texts inbox, a notification, or Book New Lead). */
export default async function CustomerTextsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ draft?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { id } = await params;
  // ?draft=1 (the ✨ Text buttons on the boards, the follow-up list and the daily brief): Onyx writes a follow-up right away.
  const { draft } = await searchParams;
  const { rows, optOut } = await customerTexts(id); // checks access
  const c = await db.customer.findUnique({ where: { id }, select: { displayName: true, phone: true } });
  if (!c) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex items-center gap-3">
        <Link href="/texts" className="text-sm text-violet-700">‹ Texts</Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold leading-tight">{can(s.perms, "customers") ? <Link href={`/customers/${id}`} className="hover:text-violet-700">{c.displayName}</Link> : c.displayName}</h1>
          <p className="text-sm text-slate-500">{fmtPhone(c.phone)}</p>
        </div>
        {c.phone && <CallButton phone={c.phone} customerId={id} className="rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700">Call</CallButton>}
      </div>
      <TextConversation customerId={id} initial={rows} optOut={optOut} canSend={canSendTexts(s.perms) && !!c.phone} ready={(await textingReady())}
        templates={await textTemplates(id, c.displayName)} tall story={await storyForCustomer(c.displayName)} onyx={can(s.perms, "ai")} autoDraft={draft === "1"} />
    </div>
  );
}
