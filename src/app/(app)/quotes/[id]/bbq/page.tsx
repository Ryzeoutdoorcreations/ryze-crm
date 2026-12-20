import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { bbqChoices, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { EMPTY_BBQ, EMPTY_FIREPIT, cleanBbq } from "@/lib/bbq-design";
import { BbqDesigner } from "@/components/bbq/bbq-designer";
import { saveBbqDesign } from "./actions";
import { designOption } from "@/lib/option-designs";
import { StartGate } from "@/components/start-gate";

export const metadata = { title: "BBQ island builder" };

/**
 * The 3D BBQ island & fire pit builder for one quote option (iPad first). `?option=<id>`: whose design (each option has its own,
 * David 2026-12-15; default the first option). `?start=firepit` starts with a fire pit instead of an island.
 */
export default async function BbqDesignerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ start?: string; option?: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const sp = await searchParams;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, status: true, customerId: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const [choices, prices, kp] = await Promise.all([bbqChoices(), bbqPrices(), kitchenProducts(false)]);
  const opt = await designOption(q.id, sp.option);
  const optName = opt.count > 1 ? ` · ${opt.name}` : "";
  const readOnly = !can(session.perms, "quotes", "edit") || ["approved", "converted", "archived"].includes(q.status);
  return (
    <div className="mx-auto max-w-7xl">
      <StartGate customerId={q.customerId} userId={session.user.id} tool="design" />
      <BbqDesigner key={opt.id} initial={opt.bbqDesign ? cleanBbq(opt.bbqDesign) : sp.start === "firepit" ? EMPTY_FIREPIT : EMPTY_BBQ} choices={choices} accessories={kp.accessories} prices={prices}
        save={saveBbqDesign.bind(null, q.id, opt.id)} readOnly={readOnly} backHref={`/quotes/${q.id}?option=${opt.id}`} title={`Quote #${q.number}${optName} · ${q.customer.displayName}`} />
    </div>
  );
}
