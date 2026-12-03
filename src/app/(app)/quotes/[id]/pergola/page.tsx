import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { pergolaChoices } from "@/lib/pergola";
import { EMPTY_DESIGN, cleanDesign } from "@/lib/pergola-design";
import { PergolaDesigner } from "@/components/pergola/pergola-designer";
import { savePergolaDesign } from "./actions";

export const metadata = { title: "Pergola designer" };

/** The 3D pergola designer for one quote (iPad first). */
export default async function PergolaDesignerPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, status: true, customerId: true, pergolaDesign: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const choices = await pergolaChoices();
  const readOnly = !can(session.perms, "quotes", "edit") || ["approved", "converted", "archived"].includes(q.status);
  const save = savePergolaDesign.bind(null, q.id);
  return (
    <div className="mx-auto max-w-7xl">
      <PergolaDesigner initial={q.pergolaDesign ? cleanDesign(q.pergolaDesign) : EMPTY_DESIGN} choices={choices} save={save} readOnly={readOnly}
        backHref={`/quotes/${q.id}`} title={`Quote #${q.number} · ${q.customer.displayName}`} />
    </div>
  );
}
