import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import ImportForm from "./import-form";

export default async function ImportPage() {
  await requireAccess("settings", "edit");
  const [past, counts] = await Promise.all([
    db.importBatch.findMany({ orderBy: { createdAt: "desc" }, take: 5, select: { id: true, status: true, stats: true, error: true, createdAt: true } }),
    Promise.all([db.customer.count(), db.quote.count(), db.job.count(), db.invoice.count()]),
  ]);
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Import from Jobber</h1>
        <p className="mt-1 text-slate-600">Upload <b>jobber-data.json</b> (customers, quotes, jobs, visits and invoices) and your
          <b> Jobber Clients … .csv</b> files (every client, with lead source and tags). Select them all at once; they load one after another.
          It&apos;s safe to run more than once: records already loaded are updated, never duplicated.</p>
        <p className="mt-2 text-sm text-slate-500">In the CRM now: {counts[0]} customers, {counts[1]} quotes, {counts[2]} jobs, {counts[3]} invoices.</p>
      </div>
      <ImportForm />
      {past.length > 0 && (
        <div>
          <h2 className="font-semibold text-slate-800">Recent imports</h2>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {past.map((b) => (
              <li key={b.id}>{date(b.createdAt)}: {b.status}{b.error ? ` (${b.error})` : ""}
                {b.stats ? `, ${Object.entries(b.stats as Record<string, number>).filter(([k]) => !k.includes(".") || k.startsWith("customers.")).map(([k, v]) => `${v} ${k.replace("customers.", "customers ")}`).join(", ")}` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
