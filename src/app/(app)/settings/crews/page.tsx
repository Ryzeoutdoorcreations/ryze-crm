import Link from "next/link";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { CREW_KINDS } from "@/lib/crews";
import { CopyBox } from "@/components/copy-box";
import type { WelcomeResult } from "@/lib/welcome-email";
import { requireCrewAdmin } from "./access";
import { addCrewAction, updateCrewAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const SITE = process.env.URL ?? "https://ryzeos.net";

export default async function CrewsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireCrewAdmin();
  const sp = await searchParams;
  const crews = await db.crewMember.findMany({ orderBy: { name: "asc" },
    include: { user: { select: { id: true, name: true, email: true } }, _count: { select: { assignments: true } } } });
  const sheets = await db.rateSheet.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } });
  const active = crews.filter((c) => c.active), hidden = crews.filter((c) => !c.active);
  const raw = (await cookies()).get("ryze_crewpw")?.value;
  const j = raw ? (JSON.parse(raw) as { userId: string; password: string; email?: WelcomeResult }) : null;
  const fresh = j ? crews.find((c) => c.user?.id === j.userId) : null;

  const Row = ({ c }: { c: (typeof crews)[number] }) => (
    <form action={updateCrewAction} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
      <input type="hidden" name="id" value={c.id} />
      <input name="name" defaultValue={c.name} className={`${input} w-44 font-medium`} aria-label="Name" />
      <select name="kind" defaultValue={c.kind} className={input} aria-label="Type">
        {Object.entries(CREW_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input name="phone" defaultValue={c.phone ?? ""} placeholder="Phone" className={`${input} w-32`} aria-label="Phone" />
      <select name="rateSheetId" defaultValue={c.rateSheetId ?? ""} className={input} aria-label="Install rate sheet">
        <option value="">No rate sheet</option>{sheets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {c.user ? <span className="text-xs text-green-800 bg-green-50 rounded px-2 py-1">Login: {c.user.email}</span>
        : <input name="email" type="email" placeholder="Email to give a login" className={`${input} w-52`} aria-label="Email for login" />}
      <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" name="active" value="1" defaultChecked={c.active} className="accent-violet-700" />Active</label>
      <span className="text-xs text-slate-500">{c._count.assignments} visit{c._count.assignments === 1 ? "" : "s"}</span>
      <button className="ml-auto rounded-md border border-slate-300 px-3 py-1 text-slate-700 hover:border-violet-400">Save</button>
    </form>
  );

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Crews</h1>
        <Link href="/settings/crews/rates" className="ml-auto rounded-md border border-violet-300 px-3 py-1.5 text-sm text-violet-800 hover:bg-violet-50">Install rate sheets →</Link>
      </div>
      <p className="text-sm text-slate-600">Add the subcontractors and installers you send to jobs. Only active <b>Field crew</b> and <b>Subcontractors</b> show in crew pickers and on the production calendar. Enter an email to give someone a login: they get the <b>Field Crew</b> role, so they only see their own jobs (customer name, address and work order) and never any prices.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {fresh && j && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-4 space-y-2">
          <p className="font-medium text-green-900">{j.email?.sent ? `✓ Login created for ${fresh.name} and emailed to ${j.email.to}. If it doesn't arrive, send them this:`
            : `Login created for ${fresh.name}${j.email && !j.email.sent ? `, but the email didn't go out (${j.email.reason})` : ""}. Send them this:`}</p>
          <CopyBox text={`Hi ${fresh.name.split(" ")[0]}, here is your login for RyzeOS, where you'll see your jobs and work orders.\n\nRyzeOS: ${SITE}/login\nEmail: ${fresh.user!.email}\nTemporary password: ${j.password}\n\nYou'll be asked to choose your own password the first time you sign in.`} />
          <p className="text-xs text-green-900">This password is only shown here for a few minutes. If it gets lost, use Reset password in Settings → Users.</p>
        </div>
      )}

      <form action={addCrewAction} className="bg-white rounded-xl border border-violet-200 p-4 flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-600">Name<input name="name" required className={`${input} block w-48`} /></label>
        <label className="text-xs text-slate-600">Type<select name="kind" defaultValue="subcontractor" className={`${input} block`}>
          {Object.entries(CREW_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-xs text-slate-600">Phone<input name="phone" className={`${input} block w-36`} /></label>
        <label className="text-xs text-slate-600">Email (gives them a login)<input name="email" type="email" placeholder="Optional" className={`${input} block w-56`} /></label>
        <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Add crew member</button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {active.map((c) => <Row key={c.id} c={c} />)}
        {!active.length && <p className="px-4 py-6 text-center text-sm text-slate-500">No crew yet. Add your first one above.</p>}
      </div>
      {hidden.length > 0 && (
        <details className="bg-white rounded-xl border border-slate-200">
          <summary className="cursor-pointer px-4 py-3 text-sm text-slate-600">Not active ({hidden.length}): people cleared out or imported from Jobber. Tick Active to bring someone back.</summary>
          <div className="divide-y divide-slate-100 border-t border-slate-100 opacity-75">{hidden.map((c) => <Row key={c.id} c={c} />)}</div>
        </details>
      )}
    </div>
  );
}
