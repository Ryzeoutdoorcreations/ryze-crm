import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { CopyBox } from "@/components/copy-box";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { emailReady } from "@/lib/email";
import type { WelcomeResult } from "@/lib/welcome-email";
import { addUser, deleteUser, saveAppLink, saveMinAppVersion, saveModManagers, updateUser } from "./actions";
import { modPeople, pickedModIds } from "@/lib/mod-call";
import { appStoreVersion } from "@/lib/app-store";
import { RepProfileForm } from "@/components/rep-profile-form";
import { BIO_MAX, DEFAULT_TITLE, TITLE_MAX, repPhotoUrl } from "@/lib/rep-profile";
import { canManagePaperwork } from "@/lib/onboarding";
import Link from "next/link";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const SITE = process.env.URL ?? "https://ryzeos.net";
// Order of the role tabs; any role not listed here follows, by name.
const ROLE_ORDER = ["owner", "general_manager", "office", "sales_rep", "setter", "production_manager", "installer", "pergola_installer", "marketing_manager", "events_manager", "event_staff"];
const rank = (key: string) => { const i = ROLE_ORDER.indexOf(key); return i < 0 ? ROLE_ORDER.length : i; };
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; role?: string }> }) {
  const { user: me, perms } = await requireAccess("settings");
  const canEditUsers = can(perms, "settings", "edit");
  const canDelete = can(perms, "settings", "delete");
  const sp = await searchParams;
  const canPickMod = ["owner", "general_manager"].includes(me.role.key);
  const [users, roles, crew, appLink, minAppVersion, storeVersion, modNow, modPicked] = await Promise.all([
    db.user.findMany({ where: { deletedAt: null }, orderBy: [{ active: "desc" }, { name: "asc" }], include: { role: true, crewMember: { select: { id: true } } } }),
    db.role.findMany({ orderBy: { name: "asc" } }),
    db.crewMember.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, userId: true } }),
    getSetting("users.appLink"),
    getSetting("app.minVersion"),
    appStoreVersion(),
    modPeople(),
    pickedModIds(),
  ]);
  const modByName = modPicked.length > 0 && modNow.some((p) => modPicked.includes(p.id));
  const canEmail = (await emailReady());
  // Role tabs: All, then one per role that has people in it (with a count).
  const roleTabs = roles.map((r) => ({ key: r.key, name: r.name, count: users.filter((u) => u.roleId === r.id).length }))
    .filter((t) => t.count > 0).sort((a, b) => rank(a.key) - rank(b.key) || a.name.localeCompare(b.name));
  const roleTab = roleTabs.find((t) => t.key === sp.role)?.key ?? "all";
  const shown = roleTab === "all" ? users : users.filter((u) => u.role.key === roleTab);
  const tabHref = (key: string) => (key === "all" ? "/settings/users" : `/settings/users?role=${encodeURIComponent(key)}`);
  // Onboarding paperwork status per person (newest first), for Owners and Admins.
  const paperworkOn = canManagePaperwork(me.role.key);
  const [paperwork, packets] = paperworkOn ? await Promise.all([
    db.onboardingSubmission.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, userId: true, status: true, completedAt: true } }),
    db.onboardingPacket.findMany({ where: { active: true }, select: { name: true, roleKeys: true } }),
  ]) : [[], []];
  const paperOf = (id: string) => paperwork.find((p) => p.userId === id);
  // A temporary password just made: shown once (it lives in a cookie for 5 minutes, only for this page).
  let fresh: { user: (typeof users)[number]; password: string; email?: WelcomeResult } | null = null;
  try {
    const raw = (await cookies()).get("ryze_newpw")?.value;
    const j = raw ? (JSON.parse(raw) as { userId: string; password: string; email?: WelcomeResult }) : null;
    const u = j && users.find((x) => x.id === j.userId);
    if (u && j) fresh = { user: u, password: j.password, email: j.email };
  } catch { /* ignore */ }

  return (
    <div className="space-y-5 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Users</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {fresh && fresh.email?.sent && (
        <div className="rounded-xl border border-green-300 bg-green-50 p-4 space-y-2">
          <p className="font-semibold text-green-900">✓ {fresh.user.name}&apos;s login was emailed to {fresh.email.to}.</p>
          <p className="text-sm text-green-900">It has the sign-in link, their email and a temporary password. If it doesn&apos;t show up (check spam), you can text them this instead:</p>
          <details className="text-sm"><summary className="cursor-pointer text-violet-700">Show the message to copy</summary>
            <div className="mt-2"><CopyBox text={`Hi ${fresh.user.name.split(" ")[0]}, here is your login for RyzeOS.\n\nRyzeOS: ${SITE}/login\nEmail: ${fresh.user.email}\nTemporary password: ${fresh.password}\n\nYou'll be asked to choose your own password the first time you sign in.`} /></div>
          </details>
          <p className="text-xs text-green-900">This password is only shown here for a few minutes.</p>
        </div>
      )}
      {fresh && !fresh.email?.sent && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
          <p className="font-semibold text-amber-900">{fresh.user.name}&apos;s login is ready, but the email didn&apos;t go out. Send them this message instead:</p>
          {fresh.email && !fresh.email.sent && <p className="text-sm text-amber-900">Why: {fresh.email.reason}</p>}
          <CopyBox text={`Hi ${fresh.user.name.split(" ")[0]}, here is your login for RyzeOS.\n\nRyzeOS: ${SITE}/login\nEmail: ${fresh.user.email}\nTemporary password: ${fresh.password}\n\nYou'll be asked to choose your own password the first time you sign in.`} />
          <p className="text-xs text-amber-900">This password is only shown here for a few minutes. If it gets lost, use Reset password to make a new one.</p>
        </div>
      )}

      <form action={addUser} className="bg-white rounded-xl border border-slate-200 p-4 grid gap-2 sm:grid-cols-4">
        <p className="sm:col-span-4 font-semibold text-slate-900">Add a user</p>
        <input name="name" required placeholder="Full name" className={input} />
        <input name="email" required type="email" placeholder="Email (their login)" className={input} />
        <input name="phone" placeholder="Phone (optional)" className={input} />
        <select name="roleId" required defaultValue="" className={input}><option value="" disabled>Role…</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <button className="justify-self-start rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add user</button>
        {paperworkOn && packets.length > 0 && <label className="sm:col-span-3 flex items-center gap-2 self-center text-sm text-slate-700"><input type="checkbox" name="paperwork" value="skip" className="accent-violet-700" />
          Skip onboarding paperwork for this person <span className="text-xs text-slate-500">({packets.map((p) => p.name).join(", ")}: sent automatically to {packets.flatMap((p) => p.roleKeys).map((k) => roles.find((r) => r.key === k)?.name ?? k).join(", ")})</span></label>}
        <p className="sm:col-span-3 self-center text-xs text-slate-500">{canEmail
          ? "We email them the sign-in link and a temporary password right away. You'll also get a message you can copy, just in case."
          : "A temporary password is made for them, with a message you can copy and send. (Connect email in Settings → Integrations to send it automatically.)"}</p>
      </form>

      <nav aria-label="Filter users by role" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {[{ key: "all", name: "All", count: users.length }, ...roleTabs].map((t) => {
          const on = t.key === roleTab;
          return (
            <Link key={t.key} href={tabHref(t.key)} scroll={false} aria-current={on ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm font-medium ${on ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
              {t.name} <span className={`ml-1 rounded-full px-1.5 text-xs ${on ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"}`}>{t.count}</span>
            </Link>
          );
        })}
      </nav>

      <ul className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {shown.length === 0 && <li className="p-4 text-sm text-slate-500">No one has this role yet.</li>}
        {shown.map((u) => (
          <li key={u.id} className={`p-4 space-y-2 ${u.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {u.photoAt ? <img src={repPhotoUrl(u, false)!} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-600">{u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>}
              <div className="min-w-48">
                <p className="font-medium text-slate-900">{u.name}{u.id === me.id && <span className="text-slate-400 font-normal"> (you)</span>}
                  {!u.active && <span className="ml-2 text-xs text-red-700">Turned off</span>}
                  {u.mustChangePassword && u.active && <span className="ml-2 text-xs text-amber-700">Hasn&apos;t set their password yet</span>}
                  {paperworkOn && (() => { const p = paperOf(u.id); return p ? (
                    <a href={p.status === "done" ? `/api/onboarding/signed/${p.id}` : `/settings/onboarding?tab=people#p-${p.id}`} target={p.status === "done" ? "_blank" : undefined} rel="noreferrer"
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs font-normal ${p.status === "done" ? "bg-emerald-50 text-emerald-800" : p.status === "skipped" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800"}`}>
                      {p.status === "done" ? "📄 Paperwork signed" : p.status === "skipped" ? "Paperwork skipped" : "📝 Paperwork not done"}</a>) : null; })()}</p>
                <p className="text-sm text-slate-500">{u.email}</p>
                {u.mustChangePassword && u.active && (u.welcomeEmailError
                  ? <p className="text-xs text-red-700">Login email didn&apos;t send: {u.welcomeEmailError}</p>
                  : u.welcomeEmailAt ? <p className="text-xs text-slate-500">Login emailed {when(u.welcomeEmailAt)}</p> : null)}
              </div>
              {u.id === me.id ? <span className="text-sm text-slate-600">{u.role.name}</span> : (
                <form action={updateUser} className="flex gap-1"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="role" />
                  <select name="roleId" defaultValue={u.roleId} className={input}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                  <button className="rounded-md border border-slate-300 px-2 text-sm">Save</button></form>
              )}
              {u.role.key === "installer" && crew.length > 0 && (
                <form action={updateUser} className="flex gap-1 items-center"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="crew" />
                  <select name="crewMemberId" defaultValue={u.crewMember?.id ?? ""} className={input} aria-label="Crew member">
                    <option value="">Crew name in the schedule…</option>
                    {crew.filter((c) => !c.userId || c.userId === u.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  <button className="rounded-md border border-slate-300 px-2 text-sm">Link</button></form>
              )}
              {u.id !== me.id && (
                <div className="ml-auto flex items-center gap-2">
                  {!u.active && (
                    <form action={updateUser}><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="activate" />
                      <button className="rounded-md border border-teal-300 px-2.5 py-1 text-xs text-teal-800">Turn login back on</button></form>
                  )}
                  {canDelete && (
                    <details className="confirm-pop">
                      <summary className="cursor-pointer rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-700">Delete user</summary>
                      <form action={deleteUser} className="confirm-pop-panel rounded-2xl border border-red-200 bg-white p-5 shadow-xl space-y-3 text-sm">
                        <input type="hidden" name="userId" value={u.id} />
                        <p>Delete <b>{u.name}</b>? They can&apos;t sign in anymore. Their upcoming appointments go back to &quot;No rep yet&quot; and their customers become unassigned. Past history keeps their name, and their sales still count on the leaderboard and in Reports.</p>
                        <button className="w-full rounded-md bg-red-700 py-2.5 text-white font-medium">Yes, delete {u.name.split(" ")[0]}</button>
                      </form>
                    </details>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <details><summary className="cursor-pointer text-violet-700">Edit name, email, phone</summary>
                <form action={updateUser} className="mt-2 flex flex-wrap gap-1"><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="details" />
                  <input name="name" defaultValue={u.name} required className={input} aria-label="Name" />
                  <input name="email" type="email" defaultValue={u.email} required className={input} aria-label="Email" />
                  <input name="phone" defaultValue={u.phone ?? ""} placeholder="Phone" className={input} aria-label="Phone" />
                  <button className="rounded-md border border-slate-300 px-2">Save</button></form>
              </details>
              {canEditUsers && (
                <details className="basis-full sm:basis-auto"><summary className="cursor-pointer text-violet-700">Photo &amp; bio for customers{!u.photoAt && !u.bio ? <span className="ml-1 text-xs text-amber-700">(not set)</span> : null}</summary>
                  <div className="mt-2 max-w-lg rounded-lg border border-slate-200 p-3">
                    <RepProfileForm userId={u.id} name={u.name} title={u.jobTitle ?? ""} bio={u.bio ?? ""} photo={repPhotoUrl(u, false)}
                      defaultTitle={DEFAULT_TITLE} bioMax={BIO_MAX} titleMax={TITLE_MAX} self={u.id === me.id} />
                  </div>
                </details>
              )}
              {u.id !== me.id && u.active && u.mustChangePassword && (
                <form action={updateUser}><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="welcome" />
                  <button className="text-violet-700 hover:underline" title="Makes a new temporary password and emails it. The old one stops working.">
                    {canEmail ? "Resend welcome email" : "Make a new temporary password"}</button></form>
              )}
              {u.id !== me.id && u.active && !u.mustChangePassword && (
                <form action={updateUser}><input type="hidden" name="userId" value={u.id} /><input type="hidden" name="op" value="password" />
                  <button className="text-violet-700 hover:underline">{canEmail ? "Reset password (emails them a new temporary one)" : "Reset password (makes a new temporary one)"}</button></form>
              )}
            </div>
          </li>
        ))}
      </ul>

      {canPickMod && (
        <section id="mod-managers" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <p className="font-semibold text-slate-900">📞 MOD managers</p>
          <p className="text-sm text-slate-700">Reps pick one of these as &ldquo;who took the MOD call&rdquo; after a sale:{" "}
            <b>{modNow.length ? modNow.map((p) => p.name).join(", ") : "nobody yet"}</b></p>
          <p className="text-xs text-slate-500">{modByName ? "Picked by name below." : "Nobody picked by name yet, so everyone with the Owner, Admin or Sales Manager role shows."}</p>
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-violet-700">Choose MOD managers</summary>
            <form action={saveModManagers} className="mt-3 space-y-3">
              <div className="grid gap-1 sm:grid-cols-2">
                {users.filter((u) => u.active && u.email !== "appreview@ryzeos.net").map((u) => (
                  <label key={u.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 has-[:checked]:border-violet-400 has-[:checked]:bg-violet-50">
                    <input type="checkbox" name="modIds" value={u.id} defaultChecked={modNow.some((p) => p.id === u.id)} className="h-5 w-5 accent-violet-700" />
                    <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{u.name}</span>
                      <span className="block text-xs text-slate-500">{u.role.name}</span></span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">Untick everyone and save to go back to the Owner, Admin and Sales Manager roles. Past MOD calls keep the name they were saved with.</p>
              <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save MOD managers</button>
            </form>
          </details>
        </section>
      )}

      <form action={saveAppLink} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">iPhone / iPad app link in login emails</p>
        <p className="text-xs text-slate-500">Paste the App Store link (or the TestFlight invite link) once the RyzeOS app is out. Until then, login emails tell people to add RyzeOS to their Home Screen.</p>
        <div className="flex flex-wrap gap-2">
          <input name="appLink" type="url" defaultValue={appLink} placeholder="https://apps.apple.com/…" className={`${input} min-w-0 flex-1`} aria-label="App link" />
          <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Save</button>
        </div>
      </form>

      <form action={saveMinAppVersion} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">App update popup</p>
        <p className="text-sm text-slate-700">
          Version on the App Store now: <b>{storeVersion ?? "couldn't reach Apple right now"}</b>
        </p>
        <p className="text-xs text-slate-500">When someone opens the iPhone/iPad app on an older version than the App Store has, the home screen shows
          an &ldquo;Update now&rdquo; popup (with a Later button). It only appears once Apple releases the new version, and never in a browser.
          To make everyone update, type the oldest version still allowed: anyone older gets the popup with no Later button.</p>
        <div className="flex flex-wrap gap-2">
          <input name="minVersion" defaultValue={minAppVersion} placeholder="e.g. 1.7 (blank = just suggest)" inputMode="decimal"
            className={`${input} min-w-0 flex-1`} aria-label="Oldest app version allowed" />
          <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Save</button>
        </div>
      </form>
    </div>
  );
}
