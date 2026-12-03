import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { bbqChoices, bbqPrices, kitchenProducts } from "@/lib/bbq";
import { EMPTY_BBQ, EMPTY_FIREPIT, cleanBbq } from "@/lib/bbq-design";
import { BbqDesigner } from "@/components/bbq/bbq-designer";
import { saveBbqDesign } from "./actions";

export const metadata = { title: "BBQ island builder" };

/** The 3D BBQ island & fire pit builder for one quote (iPad first). `?start=firepit` starts with a fire pit instead of an island. */
export default async function BbqDesignerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ start?: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const sp = await searchParams;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, status: true, customerId: true, bbqDesign: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const [choices, prices, kp] = await Promise.all([bbqChoices(), bbqPrices(), kitchenProducts(false)]);
  const readOnly = !can(session.perms, "quotes", "edit") || ["approved", "converted", "archived"].includes(q.status);
  return (
    <div className="mx-auto max-w-7xl">
      <BbqDesigner initial={q.bbqDesign ? cleanBbq(q.bbqDesign) : sp.start === "firepit" ? EMPTY_FIREPIT : EMPTY_BBQ} choices={choices} accessories={kp.accessories} prices={prices}
        save={saveBbqDesign.bind(null, q.id)} readOnly={readOnly} backHref={`/quotes/${q.id}`} title={`Quote #${q.number} · ${q.customer.displayName}`} />
    </div>
  );
}
