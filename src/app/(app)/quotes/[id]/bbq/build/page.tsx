import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { kitchenProducts } from "@/lib/bbq";
import { cleanBbq } from "@/lib/bbq-design";
import { BbqBuildSheet } from "@/components/bbq/bbq-build-sheet";
import { designOption } from "@/lib/option-designs";
import { StartGate } from "@/components/start-gate";

export const metadata = { title: "BBQ builder drawing" };

/** The measured drawing of a quote's BBQ island / fire pit design, to hand to the builder (save as a picture or print). */
export default async function BbqBuildPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ option?: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, customerId: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const opt = await designOption(q.id, (await searchParams).option);
  if (!opt.bbqDesign) notFound();
  const optName = opt.count > 1 ? ` · ${opt.name}` : "";
  const { accessories } = await kitchenProducts(false);
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <StartGate customerId={q.customerId} userId={session.user.id} tool="design" />
      <div className="print:hidden">
        <Link href={`/quotes/${q.id}?option=${opt.id}`} className="text-sm text-violet-700">← Quote #{q.number}{optName} · {q.customer.displayName}</Link>
        <h1 className="text-2xl font-bold text-slate-900">Builder drawing</h1>
        <p className="text-sm text-slate-600">Every measurement the builder needs, to scale. It updates by itself when the design changes.</p>
      </div>
      <BbqBuildSheet design={cleanBbq(opt.bbqDesign)} accessories={accessories} title={`${q.customer.displayName} · Quote #${q.number}${optName} · outdoor kitchen`} />
    </div>
  );
}
