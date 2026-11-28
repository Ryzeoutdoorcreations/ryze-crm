import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { addUser, updateUser } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { user: me } = await requireAccess("settings");
  const sp = await searchParams;
  const [users, roles] = await Promise.all([
    db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { role: true } }),
    db.role.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="space-y-5 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Users</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <form action={addUser} className="bg-white rounded-xl border border-slate-200 p-4 grid gap-2 sm:grid-cols-3">
        <p className="sm:col-span-3 font-semibold text-slate-900">Add a user</p>
        <input name="name" required placeholder="Full name" className={input} />
        <input name="email" required type="email" placeholder="Email (their login)" className={input} />
        <input name="phone" placeholder="Phone (optional)" className={input} />
        <select name="roleId" required defaultValue="" className={input}><option value="" disabled>Role…</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <input name="password" required minLength={8} placeholder="Temporary password (8+ characters)" autoComplete="new-password" className={input} />
        <button className="justify-self-start rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add user</button>
        <p className="sm:col-span-3 text-xs text-slate-500">Give them the temporary password in person or by phone, not by text or email.</p>
      </form>

      <ul className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {users.map((u) => (
          <li key={u.id} className={`p-4 flex flex-wrap gap-x-4 gap-y-2 items-center ${u.active ? "" : "opacity-60"}`}>
            <div className="min-w-48">
              <p className="font-medium text-slate-900">{u.name}{u.id === me.id && <span className="text-slate-400 font-normal"> (you)</span>}{!u.active && <span className="ml-2 text-xs text-red-700">Turned off</span>}</p>
              <p className="text-sm text-slate-500">{u.email}</p>
            </div>
            {u.id === me.id ? <span className="text-sm text-slate-600">{u.role.name}</span> : (
              <form action={updateUser} className="flex gap-1"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="role" />
                <select name="roleId" defaultValue={u.roleId} className={input}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                <button className="rounded-md border border-slate-300 px-2 text-sm">Save</button></form>
            )}
            <details className="text-sm"><summary className="cursor-pointer text-violet-700">Reset password</summary>
              <form action={updateUser} className="mt-2 flex gap-1"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="password" />
                <input name="password" minLength={8} required placeholder="New password" autoComplete="new-password" className={input} />
                <button className="rounded-md border border-slate-300 px-2">Set</button></form>
            </details>
            {u.id !== me.id && (
              <form action={updateUser} className="ml-auto"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value={u.active ? "deactivate" : "activate"} />
                <button className={`rounded-md border px-2.5 py-1 text-xs ${u.active ? "border-red-300 text-red-700" : "border-teal-300 text-teal-800"}`}>{u.active ? "Turn off login" : "Turn login back on"}</button></form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
