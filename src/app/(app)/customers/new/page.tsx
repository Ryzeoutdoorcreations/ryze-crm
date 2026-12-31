import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { placesReady } from "@/lib/places";
import { FocusFirst } from "@/components/focus-first";
import { AddCustomerForm } from "./form";

/** Add a customer without making them a lead (David, 2026-12-31). See src/lib/customer-add.ts. */
export default async function NewCustomerPage() {
  const { perms } = await requireAccess("customers", "create");
  const sources = await db.leadSource.findMany({ where: { active: true, NOT: { name: { startsWith: "Jobber" } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <Link href="/customers" className="text-sm font-medium text-violet-700">‹ Customers</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Add customer</h1>
        <p className="mt-1 text-sm text-slate-600">They go straight into Customers, not the Lead pipeline, and nothing is sent to them.
          {can(perms, "leads", "create") && <> New inquiry? Use <Link href="/leads" className="font-medium text-violet-700 underline">Book New Lead</Link>.</>}</p>
      </div>
      <AddCustomerForm sources={sources} lookup={placesReady()} />
      <FocusFirst form="customer-form" />
    </div>
  );
}
