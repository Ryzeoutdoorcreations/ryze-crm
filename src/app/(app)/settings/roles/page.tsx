import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { ACTIONS, ACTION_LABELS, MODULE_INFO, MODULES, can, type PermissionMap } from "@/lib/permissions";
import { BulkButtons, BulkCheckbox } from "@/components/bulk-check";
import { addRole, deleteRole, saveRolePermissions } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function RolesPage({ searchParams }: { searchParams: Promise<{ role?: string; ok?: string; error?: string }> }) {
  const { perms: myPerms } = await requireAccess("settings");
  const sp = await searchParams;
  const roles = await db.role.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { users: true } } } });
  const role = roles.find((r) => r.key === sp.role) ?? roles.find((r) => r.key !== "owner") ?? roles[0];
  const perms = (role?.permissions ?? {}) as PermissionMap;
  const locked = role?.key === "owner" || !can(myPerms, "settings", "edit");
  const built = MODULES.filter((m) => MODULE_INFO[m].built), later = MODULES.filter((m) => !MODULE_INFO[m].built);

  const rows = (mods: typeof MODULES[number][], section: string) => mods.map((m) => (
    <tr key={m} className="border-t border-slate-100">
      <td className="py-2 pr-3">
        <p className="font-medium text-slate-800">{MODULE_INFO[m].label}</p>
        {MODULE_INFO[m].note && <p className="text-xs text-slate-500">{MODULE_INFO[m].note}</p>}
      </td>
      <td className="text-center border-r border-slate-100">
        <BulkCheckbox group={`row-${m}`} label={`All of ${MODULE_INFO[m].label}`} disabled={locked} />
      </td>
      {ACTIONS.map((a) => (
        <td key={a} className="text-center">
          <input type="checkbox" name={`${m}:${a}`} defaultChecked={perms[m]?.includes(a)} disabled={locked} data-groups={`all ${section} row-${m} col-${a}`} className="h-5 w-5 accent-violet-700" aria-label={`${MODULE_INFO[m].label}: ${ACTION_LABELS[a]}`} />
        </td>
      ))}
    </tr>
  ));

  return (
    <div className="space-y-5 max-w-5xl">
      <h1 className="text-2xl font-bold text-slate-900">Roles & permissions</h1>
      <p className="text-sm text-slate-600">Each person has one role (set it in Users). A role decides which areas they see in the menu and what they can do there.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <Link key={r.id} href={`/settings/roles?role=${r.key}`} className={`rounded-full px-3 py-1 border text-sm ${r.id === role?.id ? "bg-slate-900 text-white border-slate-900" : "border-slate-300 bg-white"}`}>
            {r.name} <span className="opacity-60">{r._count.users}</span>
          </Link>
        ))}
      </div>

      {role && (
        <div key={role.id}>
        <form action={saveRolePermissions} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <input type="hidden" name="roleId" value={role.id} />
          <div className="flex flex-wrap gap-2">
            <input name="name" defaultValue={role.name} disabled={locked} className={`${input} font-semibold`} aria-label="Role name" />
            <input name="description" defaultValue={role.description ?? ""} disabled={locked} placeholder="What this role is for" className={`${input} grow`} aria-label="Description" />
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="ownRecordsOnly" defaultChecked={role.ownRecordsOnly} disabled={locked} className="mt-0.5 h-4 w-4 accent-violet-700" />
            <span><b>Only their own records.</b> They see only customers assigned to them, deals they own and appointments they run (and the quotes, contracts and invoices for those customers). Everyone else&apos;s are hidden.</span>
          </label>
          {role.key === "owner" && <p className="text-sm text-slate-600">The Owner role always has full access to everything, so nobody can get locked out.</p>}
          {!locked && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-sm font-medium text-slate-700">Every box for {role.name}:</span>
              <BulkButtons group="all" />
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead><tr className="text-slate-500 align-bottom">
                <th className="text-left font-medium py-1">Area</th>
                <th className="font-medium w-14 border-r border-slate-100">All</th>
                {ACTIONS.map((a) => (
                  <th key={a} className="font-medium w-20 pb-1">
                    <span className="block">{ACTION_LABELS[a]}</span>
                    <BulkCheckbox group={`col-${a}`} label={`${ACTION_LABELS[a]} for every area`} disabled={locked} className="mt-1" />
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {!locked && <tr><td colSpan={8} className="pt-2 pb-1"><span className="mr-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Live areas</span><BulkButtons group="built" /></td></tr>}
                {rows(built, "built")}
              </tbody>
              <tbody>
                <tr><td colSpan={8} className="pt-5 pb-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Not built yet: set these now and they apply when each area goes live</p>
                  {!locked && <div className="mt-1.5"><BulkButtons group="later" /></div>}
                </td></tr>
                {rows(later, "later")}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Ticking Add, Edit, Approve, Delete or Export also gives See. Untick everything in a row to hide that area from this role. The All column and the boxes under each heading tick or untick a whole row or column. Nothing changes until you press Save.</p>
          {!locked && <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save {role.name}</button>}
        </form>
        </div>
      )}

      {can(myPerms, "settings", "create") && (
        <form action={addRole} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-2 items-end">
          <p className="basis-full font-semibold text-slate-900">Add a role</p>
          <input name="name" required placeholder="e.g. Senior Setter" className={input} />
          <label className="text-xs text-slate-600">Start from<select name="copyFrom" defaultValue={role?.id} className={`${input} block`}>
            <option value="">Nothing ticked</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <button className="rounded-md border border-violet-300 px-3 py-1.5 text-sm text-violet-800">Add role</button>
        </form>
      )}

      {role && role.key !== "owner" && can(myPerms, "settings", "delete") && (
        <form action={deleteRole}><input type="hidden" name="roleId" value={role.id} />
          <button className="text-sm text-red-700 hover:underline">Delete the {role.name} role{role._count.users ? ` (move its ${role._count.users} ${role._count.users === 1 ? "person" : "people"} first)` : ""}</button></form>
      )}
    </div>
  );
}
