import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ownerSession } from "@/lib/jobber/access";
import { jobberView } from "./actions";
import JobberDashboard from "./dashboard";

export const dynamic = "force-dynamic";

/** Settings > Jobber migration: connect Jobber (read-only), copy everything over, check totals, undo. Owners only. */
export default async function JobberPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  if (!(await ownerSession())) redirect("/settings");
  const [view, sp, h] = await Promise.all([jobberView(), searchParams, headers()]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "ryzeos.net";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const callback = process.env.JOBBER_REDIRECT_URI ?? `${proto}://${host}/api/jobber/oauth/callback`;
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Jobber migration</h1>
        <p className="mt-1 text-slate-600">Copies everything from Jobber into RyzeOS through Jobber&apos;s official API, so you can cancel Jobber.
          It only <b>reads</b> from Jobber and never changes anything there. Safe to run again: records already here are matched by their Jobber ID and updated, never duplicated.</p>
        <p className="mt-1 text-sm text-slate-500">While it runs, no texts, emails, review requests, sale celebrations, commissions, payroll or automations are triggered.</p>
      </div>
      {sp.connected && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Jobber is connected.</p>}
      {sp.error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{sp.error === "missing_keys" ? "Add JOBBER_CLIENT_ID and JOBBER_CLIENT_SECRET in Netlify first (steps below), then redeploy." : sp.error}</p>}
      <JobberDashboard initial={view} callback={callback} />
    </div>
  );
}
