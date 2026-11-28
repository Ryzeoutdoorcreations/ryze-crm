import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { changeOwnPassword } from "@/lib/account-actions";

const field = "w-full rounded-md border border-slate-300 px-3 py-2";

/** First sign-in with a temporary password: choose your own before going on. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mustChangePassword) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <form action={changeOwnPassword} className="w-full max-w-sm bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h1 className="text-xl font-bold text-slate-900">Welcome, {session.user.name.split(" ")[0]}</h1>
        <p className="text-sm text-slate-600">Choose your own password to finish setting up your login.</p>
        {error && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{error}</p>}
        <label className="block text-sm text-slate-700">Temporary password<input name="current" type="password" required autoComplete="current-password" className={field} /></label>
        <label className="block text-sm text-slate-700">New password (10+ characters)<input name="password" type="password" required minLength={10} autoComplete="new-password" className={field} /></label>
        <label className="block text-sm text-slate-700">New password again<input name="again" type="password" required minLength={10} autoComplete="new-password" className={field} /></label>
        <button className="w-full rounded-md bg-violet-700 py-2 font-medium text-white">Save and continue</button>
      </form>
    </main>
  );
}
