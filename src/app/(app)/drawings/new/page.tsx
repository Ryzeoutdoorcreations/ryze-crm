import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { createDrawing } from "../actions";
import { PROPERTY_ORDER } from "@/lib/properties";
import { StartGate } from "@/components/start-gate";

export const metadata = { title: "New site drawing" };
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

/** Name the drawing (and pick the property) before the drawing screen opens. */
export default async function NewDrawing({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const session = await requireAccess("quotes", "create");
  const { customer } = await searchParams;
  const c = customer ? await db.customer.findUnique({ where: { id: customer }, select: { id: true, displayName: true, properties: { select: { id: true, street1: true, city: true }, orderBy: PROPERTY_ORDER }, _count: { select: { siteDrawings: true } } } }) : null;
  if (!c) notFound();
  await assertCustomer(session, c.id);
  return (
    <div className="mx-auto max-w-md space-y-4">
      <StartGate customerId={c.id} userId={session.user.id} tool="drawing" />
      <p className="text-sm text-slate-500"><Link href={`/customers/${c.id}`} className="text-violet-700">{c.displayName}</Link></p>
      <h1 className="text-2xl font-bold text-slate-900">New site drawing</h1>
      <form action={createDrawing} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <input type="hidden" name="customerId" value={c.id} />
        <label className="block text-sm font-medium text-slate-700">Name
          <input name="name" autoFocus defaultValue={c._count.siteDrawings ? `Design ${c._count.siteDrawings + 1}` : "Backyard"} className={field} /></label>
        {c.properties.length > 1 && (
          <label className="block text-sm font-medium text-slate-700">Property
            <select name="propertyId" className={field}>{c.properties.map((p) => <option key={p.id} value={p.id}>{[p.street1, p.city].filter(Boolean).join(", ") || "Property"}</option>)}</select></label>)}
        <p className="text-sm text-slate-500">Draw on a grid in feet, like ArcSite (or switch to the satellite view of the address), or bring in a Moasure measurement.</p>
        <button data-tour="start-drawing" className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white">Start drawing</button>
      </form>
    </div>
  );
}
