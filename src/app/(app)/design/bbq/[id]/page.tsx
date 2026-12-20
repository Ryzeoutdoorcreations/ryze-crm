import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { bbqChoices, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { EMPTY_BBQ, cleanBbq } from "@/lib/bbq-design";
import { BbqDraftDesigner } from "@/components/design/bbq-draft-designer";
import { linkBbqDraft, openQuotesFor, saveBbqDraft, searchCustomers } from "../../actions";
import { StartGate } from "@/components/start-gate";

export const metadata = { title: "BBQ island builder" };

/** A BBQ island / fire pit started from the Ryze Design Tool, before it belongs to a client. Once linked, it opens on the client's quote. */
export default async function DraftBbqPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.pergolaDraft.findUnique({ where: { id }, select: { id: true, kind: true, design: true, createdById: true, quoteId: true, linkedAt: true, customerId: true } });
  if (!d || (d.createdById !== s.user.id && !can(s.perms, "quotes", "approve"))) notFound();
  if (d.kind !== "bbq") redirect(`/design/pergola/${d.id}`);
  if (d.linkedAt && d.quoteId) redirect(`/quotes/${d.quoteId}/bbq`);
  const [choices, prices, kp] = await Promise.all([bbqChoices(), bbqPrices(), kitchenProducts(false)]);
  const pc = d.customerId ? await db.customer.findUnique({ where: { id: d.customerId }, select: { id: true, displayName: true, billingStreet1: true, billingCity: true, phone: true } }) : null;
  const preset = pc ? { id: pc.id, name: pc.displayName, sub: [pc.billingStreet1, pc.billingCity].filter(Boolean).join(", ") || pc.phone || "" } : null;
  return (
    <div className="mx-auto max-w-7xl">
      <StartGate customerId={d.customerId} userId={s.user.id} tool="design" />
      <BbqDraftDesigner initial={d.design ? cleanBbq(d.design) : EMPTY_BBQ} choices={choices} accessories={kp.accessories} prices={prices} readOnly={!can(s.perms, "quotes", "edit")}
        canCreate={can(s.perms, "quotes", "create")} save={saveBbqDraft.bind(null, d.id)} search={searchCustomers} quotesFor={openQuotesFor}
        preset={preset} link={linkBbqDraft.bind(null, d.id)} />
    </div>
  );
}
