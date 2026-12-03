import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { changeOwnPassword, deleteOwnAccount, unblockPerson, updateOwnName } from "@/lib/account-actions";
import { db } from "@/lib/db";
import { ThemePicker } from "@/components/theme-picker";
import { asTheme } from "@/lib/theme";
import { RepProfileForm } from "@/components/rep-profile-form";
import { BIO_MAX, DEFAULT_TITLE, TITLE_MAX, repPhotoUrl } from "@/lib/rep-profile";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user } = session;
  const sp = await searchParams;
  const signedPaperwork = await db.onboardingSubmission.findMany({ where: { userId: user.id, status: "done" }, select: { id: true, completedAt: true, packet: { select: { name: true } } }, orderBy: { completedAt: "desc" } });
  const blockRows = await db.chatBlock.findMany({ where: { userId: user.id }, select: { blockedId: true } });
  const blocked = blockRows.length ? await db.user.findMany({ where: { id: { in: blockRows.map((b) => b.blockedId) } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  return (
    <div className="space-y-5 max-w-xl">
      <h1 className="text-2xl font-bold text-slate-900">My account</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {signedPaperwork.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <p className="font-semibold text-slate-900">Your signed paperwork</p>
          {signedPaperwork.map((s) => <a key={s.id} href={`/api/onboarding/signed/${s.id}`} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
            <span>📄 {s.packet.name}</span><span className="text-slate-500">{s.completedAt?.toLocaleDateString("en-US", { timeZone: "America/Phoenix" })}</span></a>)}
        </section>)}
      <form action={updateOwnName} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">Your details</p>
        <p className="text-sm text-slate-500">{user.email} · {user.role.name}</p>
        <div className="flex flex-wrap gap-2">
          <input name="name" defaultValue={user.name} required className={input} aria-label="Name" />
          <input name="phone" defaultValue={user.phone ?? ""} placeholder="Phone" className={input} aria-label="Phone" />
          <button className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">Save</button>
        </div>
      </form>
      <section id="profile" className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 scroll-mt-20">
        <p className="font-semibold text-slate-900">Your profile for customers</p>
        <p className="text-sm text-slate-500">When you&apos;re assigned to an appointment, the customer gets a &quot;Meet your rep&quot; text and email with your photo, title and bio.</p>
        <RepProfileForm userId={user.id} name={user.name} title={user.jobTitle ?? ""} bio={user.bio ?? ""} photo={repPhotoUrl(user, false)}
          defaultTitle={DEFAULT_TITLE} bioMax={BIO_MAX} titleMax={TITLE_MAX} self />
      </section>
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
      <section id="blocked" className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">Blocked people</p>
        <p className="text-sm text-slate-500">You don&apos;t see messages or get notifications from people you block in Messages. To block someone, tap ⋯ next to one of their messages.</p>
        {blocked.length === 0 ? <p className="text-sm text-slate-400">Nobody is blocked.</p> : (
          <ul className="divide-y divide-slate-100">
            {blocked.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-900">{b.name}</span>
                <form action={unblockPerson}><input type="hidden" name="userId" value={b.id} /><button className="rounded-md border border-slate-300 px-3 py-1 text-sm">Unblock</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>
      <form id="delete" action={deleteOwnAccount} className="bg-white rounded-xl border border-red-200 p-4 space-y-2">
        <p className="font-semibold text-red-700">Delete my account</p>
        <p className="text-sm text-slate-600">This permanently deletes your RyzeOS login. You&apos;ll be signed out and can&apos;t sign in again. Your email, phone and password are removed. Work you did for the company (quotes, notes, jobs) stays on those records with your name.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input name="current" type="password" required placeholder="Your password" autoComplete="current-password" className={input} aria-label="Your password" />
          <input name="confirm" required placeholder="Type DELETE" autoCapitalize="characters" autoComplete="off" className={input} aria-label="Type DELETE to confirm" />
        </div>
        <button className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Delete my account</button>
      </form>
    </div>
  );
}
