import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { pergolaChoices } from "@/lib/pergola";
import { EMPTY_DESIGN, MAX_PERGOLAS, pergolasOf } from "@/lib/pergola-design";
import { PergolaDesigner } from "@/components/pergola/pergola-designer";
import { savePergolaDesign } from "./actions";

export const metadata = { title: "Pergola designer" };

/** The 3D pergola designer for one quote (iPad first). */
/** `?n=2` opens pergola 2 (a quote can have more than one, David 2026-12-05); one past the last starts a new one. */
export default async function PergolaDesignerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const sp = await searchParams;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, status: true, customerId: true, pergolaDesign: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const choices = await pergolaChoices();
  const readOnly = !can(session.perms, "quotes", "edit") || ["approved", "converted", "archived"].includes(q.status);
  const list = pergolasOf(q.pergolaDesign);
  const n = Math.max(0, Math.min((Number(sp.n) || 1) - 1, list.length, MAX_PERGOLAS - 1));
  const save = savePergolaDesign.bind(null, q.id, n);
  return (
    <div className="mx-auto max-w-7xl">
      <PergolaDesigner key={n} initial={list[n] ?? EMPTY_DESIGN} choices={choices} save={save} readOnly={readOnly}
        backHref={`/quotes/${q.id}`} title={`Quote #${q.number} · ${q.customer.displayName}`} heading={list.length > 1 || n > 0 ? `Pergola ${n + 1}` : undefined} />
    </div>
  );
}
