import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can } from "@/lib/permissions";
import { pergolaChoices } from "@/lib/pergola";
import { EMPTY_DESIGN, MAX_PERGOLAS, pergolasOf } from "@/lib/pergola-design";
import { PergolaDesigner } from "@/components/pergola/pergola-designer";
import { savePergolaDesign } from "./actions";
import { designOption } from "@/lib/option-designs";
import { StartGate } from "@/components/start-gate";

export const metadata = { title: "Pergola designer" };

/** The 3D pergola designer for one quote (iPad first). */
/**
 * `?option=<id>`: whose design (each option has its own, David 2026-12-15; default the first option).
 * `?n=2` opens pergola 2 (an option can have more than one, David 2026-12-05); one past the last starts a new one.
 */
export default async function PergolaDesignerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string; option?: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const sp = await searchParams;
  const q = await db.quote.findUnique({ where: { id }, select: { id: true, number: true, status: true, customerId: true, customer: { select: { displayName: true } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const choices = await pergolaChoices();
  const readOnly = !can(session.perms, "quotes", "edit") || ["approved", "converted", "archived"].includes(q.status);
  const opt = await designOption(q.id, sp.option);
  const list = pergolasOf(opt.pergolaDesign);
  const n = Math.max(0, Math.min((Number(sp.n) || 1) - 1, list.length, MAX_PERGOLAS - 1));
  const save = savePergolaDesign.bind(null, q.id, opt.id, n);
  const optName = opt.count > 1 ? ` · ${opt.name}` : "";
  return (
    <div className="mx-auto max-w-7xl">
      <StartGate customerId={q.customerId} userId={session.user.id} tool="design" />
      <PergolaDesigner key={`${opt.id}-${n}`} initial={list[n] ?? EMPTY_DESIGN} choices={choices} save={save} readOnly={readOnly}
        backHref={`/quotes/${q.id}?option=${opt.id}`} title={`Quote #${q.number}${optName} · ${q.customer.displayName}`} heading={list.length > 1 || n > 0 ? `Pergola ${n + 1}` : undefined} />
    </div>
  );
}
