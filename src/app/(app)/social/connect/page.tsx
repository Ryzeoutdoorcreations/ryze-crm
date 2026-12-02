import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { igStatus } from "@/lib/instagram";
import { canEditSocial } from "@/lib/social-rules";
import { connectInstagramAction, disconnectInstagramAction } from "./actions";

export const metadata = { title: "Connect Instagram" };
export const dynamic = "force-dynamic";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", day: "numeric", year: "numeric" });

/** Connect the business Instagram: paste an access token from the Meta app (steps below, and in David's setup doc). */
export default async function ConnectInstagramPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditSocial(s.perms)) redirect("/social");
  const [sp, ig] = await Promise.all([searchParams, igStatus()]);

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
            <span>Connected to <b>@{ig.username}</b>.{ig.expiresAt && <> RyzeOS renews the connection every week (it would run out {date(ig.expiresAt)}).</>}</span>
          </p>
          {ig.lastError && <p className="text-sm text-red-700">{ig.lastError}</p>}
          <form action={disconnectInstagramAction}>
            <button className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700">Disconnect</button>
          </form>
        </section>)}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">{ig.connected ? "Connect again (new token)" : "Paste your Instagram access token"}</h2>
        <form action={connectInstagramAction} className="space-y-3">
          <textarea name="token" required rows={4} autoComplete="off" spellCheck={false} placeholder="IGAA…"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm" />
          <button className="w-full rounded-xl bg-violet-700 px-5 py-3 text-base font-semibold text-white sm:w-auto">Connect</button>
        </form>
        <p className="text-xs text-slate-500">RyzeOS checks the token with Instagram, keeps it private (it&apos;s never shown again), and renews it on its own.</p>
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">How to get the token (about 10 minutes, once)</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>In the Instagram app, make sure the business account is a <b>Business</b> or <b>Creator</b> account (Profile › ☰ › Account type and tools).</li>
          <li>On a computer, go to <a className="font-medium text-violet-700 underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a> and log in with Facebook. Tap <b>Create app</b>.</li>
          <li>Name it <b>RyzeOS</b>. For the use case pick <b>Manage messaging &amp; content on Instagram</b>. Finish creating the app.</li>
          <li>In the app, open <b>Use cases</b> › <b>Customize</b> next to the Instagram use case › <b>API setup with Instagram login</b>.
            Under permissions, make sure <b>instagram_business_basic</b> and <b>instagram_business_content_publish</b> are added.</li>
          <li>Under <b>Generate access tokens</b>, tap <b>Add account</b>, log in as the business Instagram and allow access.
            If Instagram asks you to accept a tester invite, accept it in Instagram (Settings › Apps and websites › Tester invites), then come back.</li>
          <li>Tap <b>Generate token</b> next to the account, copy the whole token, and paste it above.</li>
        </ol>
        <p className="text-xs text-slate-500">The app can stay in Development mode: it only posts to your own account, so Meta doesn&apos;t need to review it.</p>
      </section>
    </div>
  );
}
