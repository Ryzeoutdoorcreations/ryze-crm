import { requireAccess } from "@/lib/auth";
import { backupCounts } from "@/lib/backup";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings/users");
  const tables = await backupCounts();
  const main = tables.filter((t) => t.main), rest = tables.filter((t) => !t.main);
  const row = (t: (typeof tables)[number]) => (
    <li key={t.name} className="flex items-center gap-3 py-2.5">
      <span className="flex-1 min-w-0"><span className="font-medium text-slate-800">{t.label}</span>
        <span className="ml-2 text-sm text-slate-500">{t.rows.toLocaleString()} rows</span></span>
      <a href={`/api/backup/${t.name}`} download className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Download</a>
    </li>
  );
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Backup</h1>
        <p className="mt-1 text-slate-600">Download your data as spreadsheets (CSV files that open in Excel, Numbers or Google Sheets) and keep them on your computer or Google Drive.
          Your database company (Supabase) also keeps its own daily backups on the paid plan. This is your own extra copy.</p>
        <p className="mt-2 text-sm text-slate-500">Only Owners see this page. Passwords, secret keys, photos and signatures are not included.</p>
      </div>
      <section>
        <h2 className="font-semibold text-slate-800">Main records</h2>
        <ul className="mt-1 divide-y divide-slate-100">{main.map(row)}</ul>
      </section>
      <details>
        <summary className="cursor-pointer font-semibold text-slate-800">Everything else ({rest.length} more)</summary>
        <ul className="mt-1 divide-y divide-slate-100">{rest.map(row)}</ul>
      </details>
    </div>
  );
}
