/**
 * Consent screen for an outside AI app (ChatGPT, Claude, Grok) connecting to RyzeOS's read-only MCP server.
 * The person signs in to RyzeOS as usual, sees the app and where it will send them back, ticks which areas it may
 * read, and approves or denies. Nothing here changes RyzeOS data except the new connection itself.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AREAS, AREA_KEYS, canonicalResource, cleanAreas, isLocalRedirect, sameResource } from "@/lib/mcp/core";
import { createGrantAndCode, findClient, mayConnect } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

type Params = { response_type?: string; client_id?: string; redirect_uri?: string; code_challenge?: string; code_challenge_method?: string; state?: string; scope?: string; resource?: string };

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}

/** Every check on the request. Returns the client, or a reason it can't go on (shown, never redirected: the redirect itself may be bad). */
async function check(p: Params) {
  const client = p.client_id ? await findClient(p.client_id) : null;
  if (!client) return { problem: "This AI app isn't registered with RyzeOS. Start the connection again from the AI app." } as const;
  if (!p.redirect_uri || !client.redirectUris.includes(p.redirect_uri)) return { problem: "The app's return address doesn't match what it registered." } as const;
  if (p.response_type !== "code" || p.code_challenge_method !== "S256" || !p.code_challenge || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge))
    return { problem: "The app's sign-in request is missing its security check (PKCE S256)." } as const;
  const resource = canonicalResource(await origin());
  if (p.resource && !sameResource(p.resource, resource)) return { problem: "This sign-in is for a different server." } as const;
  return { client, resource } as const;
}

const back = (uri: string, q: Record<string, string | undefined>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(q)) if (v) u.searchParams.set(k, v);
  return u.toString();
};

async function decide(formData: FormData) {
  "use server";
  const p = JSON.parse(String(formData.get("params") ?? "{}")) as Params;
  const s = await getSession();
  if (!s) redirect("/login");
  const c = await check(p);
  if ("problem" in c) redirect(`/oauth/authorize?${new URLSearchParams(p as Record<string, string>)}`);
  const iss = await origin();
  if (formData.get("decision") !== "approve") redirect(back(p.redirect_uri!, { error: "access_denied", state: p.state, iss }));
  const why = await mayConnect(s.user.id);
  if (why) redirect(back(p.redirect_uri!, { error: "access_denied", error_description: why, state: p.state, iss }));
  const areas = cleanAreas(formData.getAll("area"));
  if (!areas.length) redirect(`/oauth/authorize?${new URLSearchParams({ ...(p as Record<string, string>), none: "1" })}`);
  const code = await createGrantAndCode({ clientId: c.client.clientId, clientName: c.client.name, userId: s.user.id, scopes: areas, resource: c.resource, redirectUri: p.redirect_uri!, codeChallenge: p.code_challenge! });
  redirect(back(p.redirect_uri!, { code, state: p.state, iss }));
}

export default async function Authorize({ searchParams }: { searchParams: Promise<Params & { none?: string }> }) {
  const { none, ...p } = await searchParams;
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(p as Record<string, string>)}`)}`);
  const c = await check(p);
  const why = "problem" in c ? c.problem : await mayConnect(s.user.id);
  const host = p.redirect_uri ? new URL(p.redirect_uri).host : "";
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-14 w-14 rounded-xl bg-black object-contain" />
          <h1 className="mt-2 text-xl font-bold text-slate-900">Connect an AI app to RyzeOS</h1>
          <p className="text-sm text-slate-500">Signed in as {s.user.name}</p>
        </div>
        {why || "problem" in c ? (
          <>
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">{why}</p>
            {!("problem" in c) && (
              <form action={decide}>
                <input type="hidden" name="params" value={JSON.stringify(p)} />
                <button name="decision" value="deny" className="w-full rounded-md border border-slate-300 py-2 font-medium text-slate-700">Go back to the app</button>
              </form>
            )}
          </>
        ) : (
          <form action={decide} className="space-y-4">
            <input type="hidden" name="params" value={JSON.stringify(p)} />
            <div className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <p><span className="font-semibold">{c.client.name}</span> wants <span className="font-semibold">read-only</span> access to RyzeOS as you.</p>
              <p className="mt-1 text-xs text-slate-500">It will send you back to <span className="font-mono">{host}</span></p>
              {isLocalRedirect(p.redirect_uri!) && <p className="mt-1 text-xs font-semibold text-amber-700">⚠ This goes back to a program on a computer (localhost), not a known AI website. Only approve if you started this yourself.</p>}
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-slate-900">What it may read</legend>
              {none && <p className="text-sm text-red-600">Tick at least one.</p>}
              {AREA_KEYS.map((a) => (
                <label key={a} className="flex items-start gap-3 rounded-md border border-slate-200 p-3">
                  <input type="checkbox" name="area" value={a} defaultChecked className="mt-1 h-5 w-5" />
                  <span><span className="block text-sm font-medium text-slate-900">{AREAS[a].label}</span><span className="block text-xs text-slate-500">{AREAS[a].blurb}</span></span>
                </label>
              ))}
            </fieldset>
            <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
              <li>It sees only what your own role can see in RyzeOS, and can&apos;t change anything.</li>
              <li>Customer phone numbers and emails are hidden unless an Owner turns them on.</li>
              <li>Every lookup is logged. Disconnect any time in Settings › AI agents.</li>
            </ul>
            <div className="grid grid-cols-2 gap-3">
              <button name="decision" value="deny" className="rounded-md border border-slate-300 py-3 font-medium text-slate-700">Deny</button>
              <button name="decision" value="approve" className="rounded-md bg-violet-700 py-3 font-medium text-white hover:bg-violet-800">Approve</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
