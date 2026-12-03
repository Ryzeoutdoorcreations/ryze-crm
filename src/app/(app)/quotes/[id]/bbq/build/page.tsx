import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { kitchenProducts } from "@/lib/bbq";
import { cleanBbq } from "@/lib/bbq-design";
import { BbqBuildSheet } from "@/components/bbq/bbq-build-sheet";

export const metadata = { title: "BBQ builder drawing" };

/** The measured drawing of a quote's BBQ island / fire pit design, to hand to the builder (save as a picture or print). */
export default async function BbqBuildPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, customerId: true, bbqDesign: true, customer: { select: { displayName: true } } } });
  if (!q?.bbqDesign) notFound();
  await assertCustomer(session, q.customerId);
  const { accessories } = await kitchenProducts(false);
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="print:hidden">
        <Link href={`/quotes/${q.id}`} className="text-sm text-violet-700">← Quote #{q.number} · {q.customer.displayName}</Link>
        <h1 className="text-2xl font-bold text-slate-900">Builder drawing</h1>
        <p className="text-sm text-slate-600">Every measurement the builder needs, to scale. It updates by itself when the design changes.</p>
      </div>
      <BbqBuildSheet design={cleanBbq(q.bbqDesign)} accessories={accessories} title={`${q.customer.displayName} · Quote #${q.number} · outdoor kitchen`} />
    </div>
  );
}
