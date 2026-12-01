import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { changeOwnPassword, updateOwnName } from "@/lib/account-actions";
import { ThemePicker } from "@/components/theme-picker";
import { asTheme } from "@/lib/theme";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user } = session;
  const sp = await searchParams;
  return (
    <div className="space-y-5 max-w-xl">
      <h1 className="text-2xl font-bold text-slate-900">My account</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <form action={updateOwnName} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">Your details</p>
        <p className="text-sm text-slate-500">{user.email} · {user.role.name}</p>
        <div className="flex flex-wrap gap-2">
          <input name="name" defaultValue={user.name} required className={input} aria-label="Name" />
          <input name="phone" defaultValue={user.phone ?? ""} placeholder="Phone" className={input} aria-label="Phone" />
          <button className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Save</button>
        </div>
      </form>
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">Appearance</p>
        <p className="text-sm text-slate-500">Dark mode is easier on the eyes at night. &quot;Match device&quot; follows your phone or iPad setting. Customer proposals and contracts always stay light.</p>
        <ThemePicker theme={asTheme(user.theme)} />
      </section>
      <form action={changeOwnPassword} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <input type="hidden" name="from" value="account" />
        <p className="font-semibold text-slate-900">Change password</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <input name="current" type="password" required placeholder="Current password" autoComplete="current-password" className={input} />
          <input name="password" type="password" required minLength={10} placeholder="New (10+ characters)" autoComplete="new-password" className={input} />
          <input name="again" type="password" required minLength={10} placeholder="New again" autoComplete="new-password" className={input} />
        </div>
        <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Change password</button>
      </form>
    </div>
  );
}
