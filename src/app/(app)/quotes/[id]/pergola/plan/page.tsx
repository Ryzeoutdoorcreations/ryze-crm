import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { pergolaChoices } from "@/lib/pergola";
import { cleanDesign, designPalette } from "@/lib/pergola-design";
import { PergolaBuildSheet } from "@/components/pergola/pergola-build-sheet";

export const metadata = { title: "Pergola installer plan" };

/** The measured plan of a quote's pergola design for the installer (save as a picture or print). */
export default async function PergolaPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, customerId: true, pergolaDesign: true, customer: { select: { displayName: true } } } });
  if (!q?.pergolaDesign) notFound();
  await assertCustomer(session, q.customerId);
  const design = cleanDesign(q.pergolaDesign);
  const choices = await pergolaChoices();
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="print:hidden">
        <Link href={`/quotes/${q.id}`} className="text-sm text-violet-700">← Quote #{q.number} · {q.customer.displayName}</Link>
        <h1 className="text-2xl font-bold text-slate-900">Pergola installer plan</h1>
        <p className="text-sm text-slate-600">Every measurement and pick, to scale. It updates by itself when the design changes, and the installer sees it on their pergola install page.</p>
      </div>
      <PergolaBuildSheet design={design} palette={designPalette(design, choices)} title={`${q.customer.displayName} · Quote #${q.number} · pergola`} />
    </div>
  );
}
