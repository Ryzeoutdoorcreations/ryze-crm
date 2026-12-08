import { getSession } from "@/lib/auth";
import { certificateName, programStatus } from "@/lib/academy-program";
import { redirect } from "next/navigation";
import { changeOwnPassword, deleteOwnAccount, unblockPerson, updateOwnName } from "@/lib/account-actions";
import { db } from "@/lib/db";
import { ThemePicker } from "@/components/theme-picker";
import { asTheme } from "@/lib/theme";
import { RepProfileForm } from "@/components/rep-profile-form";
import { BIO_MAX, DEFAULT_TITLE, TITLE_MAX, repPhotoUrl } from "@/lib/rep-profile";
import { gcalAuthorizeUrl, gcalConnection, gcalReady } from "@/lib/google-calendar";
import { googleDisconnectAction, googleOptionsAction, googleSyncNowAction } from "./google-actions";
import { AutoRefresh } from "@/components/slots/auto-refresh";
import { FaceIdSetting } from "@/components/face-id";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user } = session;
  const sp = await searchParams;
  const signedPaperwork = await db.onboardingSubmission.findMany({ where: { userId: user.id, status: "done" }, select: { id: true, completedAt: true, packet: { select: { name: true } } }, orderBy: { completedAt: "desc" } });
  const blockRows = await db.chatBlock.findMany({ where: { userId: user.id }, select: { blockedId: true } });
  const [gReady, gConn] = await Promise.all([gcalReady(), gcalConnection(user.id)]);
  const gUrl = gReady ? await gcalAuthorizeUrl(user) : null;
  const blocked = blockRows.length ? await db.user.findMany({ where: { id: { in: blockRows.map((b) => b.blockedId) } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  // Training certifications (Ryze Academy programs, e.g. the Ryze 10-Step Sales Process).
  const programs = await db.academyProgram.findMany({ orderBy: { createdAt: "asc" } });
  const certRows = await db.academyProgramCert.findMany({ where: { userId: user.id } });
  const myPrograms = (await Promise.all(programs.map(async (pg) => {
    const assigned = await db.academyAssignment.count({ where: { course: { categoryId: pg.categoryId, status: "published" }, OR: [{ userId: user.id }, { roleKey: user.role.key }] } });
    const cert = certRows.find((c) => c.programId === pg.id);
    if (!assigned && !cert) return null;
    const st = cert ? null : await programStatus(user.id, pg);
    return { pg, cert, st };
  }))).filter((x) => x !== null);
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
      {myPrograms.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <p className="font-semibold text-slate-900">Training certification</p>
          {myPrograms.map(({ pg, cert, st }) => cert
            ? <a key={pg.id} href={`/academy/p/${pg.key}/certificate`} className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><span>🏆 {certificateName(pg)}</span><span>Certified {cert.issuedAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix" })}</span></a>
            : <a key={pg.id} href="/academy" className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"><span>🤝 {pg.title}</span><span className="text-slate-500">{st && st.done > 0 ? `In progress · ${st.pct}%` : "Not started"}</span></a>)}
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
      <section id="google-calendar" className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 scroll-mt-20" data-testid="google-calendar">
        <div className="flex items-center gap-2">
          <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-lg">📅</span>
          <p className="font-semibold text-slate-900">Google Calendar</p>
          {gConn && <span className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${gConn.needsReconnect || gConn.lastError ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-800"}`}>
            <span className={`h-2 w-2 rounded-full ${gConn.needsReconnect || gConn.lastError ? "bg-amber-500" : "bg-green-500"}`} />{gConn.needsReconnect ? "Needs reconnecting" : gConn.lastError ? "Problem" : "Connected"}</span>}
        </div>
        {!gConn && <>
          <ul className="space-y-2 text-sm text-slate-600">
            <li className="flex gap-2"><span aria-hidden>➡️</span><span><b className="text-slate-800">RyzeOS to Google:</b> your appointments, installs, tasks, events and time off show up on a &quot;RyzeOS&quot; calendar in your Google Calendar, and stay updated when things move.</span></li>
            <li className="flex gap-2"><span aria-hidden>⬅️</span><span><b className="text-slate-800">Google to RyzeOS:</b> when you&apos;re busy in Google (a dentist appointment, a family thing), that time is blocked in RyzeOS so nobody books you over it. Only &quot;busy&quot; shows, never what it is.</span></li>
          </ul>
          {gUrl ? <>
            <a href={gUrl} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-700 px-5 py-3.5 font-semibold text-white sm:w-auto sm:inline-flex" data-testid="gcal-connect">Connect Google Calendar</a>
            <p className="text-xs text-slate-500">Google asks you to sign in and allow two things. Leave both boxes ticked. In the iPhone app this opens in Safari; switch back to the app when it says connected.</p>
            <AutoRefresh seconds={600} />
          </> : <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{user.role.key === "owner" ? <>Almost ready: finish the Google Calendar setup in <a href="/settings/integrations#googlecalendar" className="font-medium text-violet-700 underline">Settings → Integrations</a>.</> : "Coming soon. The Owner is finishing the setup."}</p>}
        </>}
        {gConn && <>
          <p className="text-sm text-slate-600">{gConn.googleEmail ? <>Connected to <b className="text-slate-800">{gConn.googleEmail}</b>. </> : null}
            {gConn.lastSyncAt ? `Last synced ${gConn.lastSyncAt.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", hour: "numeric", minute: "2-digit" })}. ` : "First sync starting. "}Syncs every 5 minutes.</p>
          {gConn.lastError && <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">{gConn.lastError}</p>}
          {gConn.needsReconnect && gUrl && <a href={gUrl} className="flex w-full items-center justify-center rounded-xl bg-violet-700 px-5 py-3.5 font-semibold text-white sm:w-auto sm:inline-flex" data-testid="gcal-reconnect">Reconnect Google Calendar</a>}
          {!gConn.needsReconnect && <form action={googleOptionsAction} className="space-y-2">
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm"><input type="checkbox" name="push" defaultChecked={gConn.push} className="mt-0.5 h-5 w-5 shrink-0" />
              <span><b className="text-slate-800">Put my RyzeOS work on Google</b><span className="block text-slate-500">Appointments, installs, tasks, events and time off, on a &quot;RyzeOS&quot; calendar.</span></span></label>
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 text-sm"><input type="checkbox" name="pull" defaultChecked={gConn.pull} className="mt-0.5 h-5 w-5 shrink-0" />
              <span><b className="text-slate-800">Block my Google busy times in RyzeOS</b><span className="block text-slate-500">From your main Google calendar. Only &quot;busy&quot; shows, never the details.</span></span></label>
            <div className="flex flex-wrap items-center gap-2">
              <button className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium">Save</button>
              <button formAction={googleSyncNowAction} className="rounded-md bg-violet-700 px-3 py-2 text-sm font-medium text-white" data-testid="gcal-sync">Sync now</button>
            </div>
          </form>}
          <details className="confirm-pop">
            <summary className="cursor-pointer text-sm font-medium text-red-700 hover:underline">Disconnect</summary>
            <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
              <p className="text-base font-semibold text-slate-900">Disconnect Google Calendar?</p>
              <p className="text-slate-600">The RyzeOS calendar is removed from your Google account and your Google busy times stop blocking RyzeOS. Nothing in RyzeOS or your own Google events is touched.</p>
              <form action={googleDisconnectAction}><button className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white" data-testid="gcal-disconnect">Yes, disconnect</button></form>
            </div>
          </details>
        </>}
      </section>
      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <p className="font-semibold text-slate-900">Appearance</p>
        <p className="text-sm text-slate-500">Dark mode is easier on the eyes at night. &quot;Match device&quot; follows your phone or iPad setting. Customer proposals and contracts always stay light.</p>
        <ThemePicker theme={asTheme(user.theme)} />
      </section>
      <FaceIdSetting />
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
