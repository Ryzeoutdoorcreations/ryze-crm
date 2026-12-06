import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { igStatus, metaAppStatus, metaAppReady } from "@/lib/instagram";
import { canEditSocial } from "@/lib/social-rules";
import { connectInstagramAction, disconnectInstagramAction, saveMetaAppAction } from "./actions";

export const metadata = { title: "Connect Instagram" };
export const dynamic = "force-dynamic";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", day: "numeric", year: "numeric" });

/** Connect the business Instagram: save the Meta app keys once, then "Connect with Facebook" (Meta's Unified login). Pasting a token still works. */
export default async function ConnectInstagramPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditSocial(s.perms)) redirect("/social");
  const [sp, ig, app] = await Promise.all([searchParams, igStatus(), metaAppStatus()]);
  const ready = metaAppReady(app);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/social" className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-sm font-medium text-violet-700"><span className="text-lg leading-none">‹</span> Social</Link>
      <h1 className="text-2xl font-bold text-slate-900">Connect Instagram</h1>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      {ig.connected && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="flex items-start gap-2 text-sm text-slate-700">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-green-500" />
            <span>Connected to <b>@{ig.username}</b>.{ig.expiresAt ? <> The connection runs out {date(ig.expiresAt)} unless it&apos;s renewed.</> : <> The connection doesn&apos;t run out.</>}</span>
          </p>
          {ig.lastError && <p className="text-sm text-red-700">{ig.lastError}</p>}
          <form action={disconnectInstagramAction}>
            <button className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700">Disconnect</button>
          </form>
        </section>)}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">{ig.connected ? "Connect again" : "Connect with Facebook"}</h2>
        {ready ? (
          <>
            <p className="text-sm text-slate-700">Sign in with the Facebook account that manages the business, pick <b>@ryze_outdoorcreations</b> on Meta&apos;s screen, and press Continue. You&apos;ll come right back here.</p>
            <a href="/api/social/instagram/connect" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-5 py-3 text-base font-semibold text-white sm:w-auto sm:inline-flex">
              <span className="text-lg font-bold leading-none">f</span> Connect with Facebook
            </a>
          </>
        ) : (
          <p className="text-sm text-slate-700">First save your Meta app&apos;s keys below (steps at the bottom). Then a <b>Connect with Facebook</b> button shows up here.</p>
        )}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Meta app keys {ready && <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">Saved</span>}</h2>
        {app.fromEnv ? (
          <p className="text-sm text-slate-600">Set in Netlify (META_APP_ID, META_APP_SECRET{app.configId ? "" : ", META_IG_CONFIG_ID missing"}).</p>
        ) : (
          <form action={saveMetaAppAction} className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">App ID
              <input name="appId" required inputMode="numeric" defaultValue={app.appId} autoComplete="off" placeholder="2578700792627110"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-base" />
            </label>
            <label className="block text-sm font-medium text-slate-700">App secret
              <input name="appSecret" type="password" required={!app.hasSecret} autoComplete="off" spellCheck={false} placeholder={app.hasSecret ? "Saved (leave blank to keep it)" : "32 letters and numbers"}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-base" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Configuration ID
              <input name="configId" required inputMode="numeric" defaultValue={app.configId} autoComplete="off" placeholder="From API setup with Unified login"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-base" />
            </label>
            <button className="w-full rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white sm:w-auto">Save keys</button>
          </form>
        )}
        <div className="text-sm text-slate-700">
          <p>Redirect URL to paste into Meta (Facebook Login for Business › Settings › Valid OAuth Redirect URIs):</p>
          <p className="mt-1 select-all break-all rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-slate-900">{app.redirectUri}</p>
        </div>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">Set up the Meta app (about 10 minutes, once)</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>In the Instagram app, make sure the business account is a <b>Business</b> or <b>Creator</b> account (Profile › ☰ › Account type and tools), and that it&apos;s in your Meta business portfolio.</li>
          <li>At <a className="font-medium text-violet-700 underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a>, open the <b>RyzeOS</b> app (use case <b>Manage messaging &amp; content on Instagram</b>).</li>
          <li><b>Use cases</b> › <b>Customize</b> › <b>API setup with Unified login</b>. Under <b>Configure your app</b>, press <b>Create configuration</b>: name it RyzeOS, token type <b>System-user access token</b>, expiration <b>Never</b>, assets <b>Instagram accounts</b>, permissions <b>instagram_basic</b> and <b>instagram_content_publish</b>. Copy the <b>Configuration ID</b>.</li>
          <li>Left menu › <b>Facebook Login for Business</b> › <b>Settings</b>: paste the Redirect URL above into <b>Valid OAuth Redirect URIs</b> and press <b>Save changes</b>.</li>
          <li>Left menu › <b>App settings</b> › <b>Basic</b>: copy the <b>App ID</b> and the <b>App secret</b> (press Show). Save them with the Configuration ID above.</li>
          <li>Press <b>Connect with Facebook</b>.</li>
        </ol>
        <p className="text-xs text-slate-500">The app can stay in Development mode: it only posts to your own account, so Meta doesn&apos;t need to review it.</p>
      </section>

      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">Or paste an access token instead</summary>
        <form action={connectInstagramAction} className="mt-3 space-y-3">
          <textarea name="token" required rows={4} autoComplete="off" spellCheck={false} placeholder="IGAA… or EAA…"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm" />
          <button className="w-full rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white sm:w-auto">Connect</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">An Instagram token (IGAA…, from older Meta apps) or a Facebook token (EAA…, for example a system user&apos;s token from Business settings). RyzeOS keeps it private and never shows it again.</p>
      </details>
    </div>
  );
}
