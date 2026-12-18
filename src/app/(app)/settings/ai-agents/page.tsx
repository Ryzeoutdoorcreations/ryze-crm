/**
 * Settings › AI agents (Owner only, 2026-12-18): outside AI apps (ChatGPT and its Dots, Claude, Grok) reading RyzeOS
 * through the read-only MCP server. Master switch (off by default), who may connect, contact masking, notes, log
 * retention, the connections with Disconnect, an emergency stop, and the activity log.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { AREAS, MCP_TOOLS, ROLES_ALLOWED, canonicalResource, type Area } from "@/lib/mcp/core";
import { getMcpConfig } from "@/lib/mcp/oauth";
import { CopyLink } from "@/components/copy-link";
import { revokeGrantAction, saveAgentSettingsAction, stopEverythingAction } from "./actions";

export const dynamic = "force-dynamic";

const az = (d: Date | null) => (d ? d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");
const WHY: Record<string, string> = { by_user: "Disconnected", by_owner: "Disconnected by an Owner", by_app: "Disconnected from the AI app", refresh_replay: "Ended for safety: a sign-in token was reused",
  code_replay: "Ended for safety: a sign-in code was reused", user_inactive: "Login no longer active", user_not_allowed: "Person taken off the allowed list", switched_off: "Emergency stop" };

export default async function AiAgentsPage({ searchParams }: { searchParams: Promise<{ saved?: string; stopped?: string; who?: string; tool?: string; status?: string }> }) {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings");
  const sp = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "ryzeos.net";
  const url = canonicalResource(`${host.startsWith("localhost") ? "http" : "https"}://${host}`);
  const where = { ...(sp.who ? { userId: sp.who } : {}), ...(sp.tool ? { tool: sp.tool } : {}), ...(sp.status ? { status: sp.status } : {}) };
  const [cfg, users, grants, calls, today] = await Promise.all([
    getMcpConfig(),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true, key: true } } } }),
    db.externalGrant.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.agentCall.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 }),
    db.agentCall.count({ where: { createdAt: { gte: new Date(Date.now() - 864e5) } } }),
  ]);
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const open = grants.filter((g) => !g.revokedAt);
  const card = "rounded-xl border border-slate-200 bg-white p-4 space-y-3";
  const btn = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div className="max-w-3xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">AI agents</h1>
        <p className="text-sm text-slate-500">Let ChatGPT (and its Dots), Claude or Grok read RyzeOS. Read-only: they can never change anything. Each person connects their own AI app and it only sees what their role can see.</p>
      </header>
      {sp.saved && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">Saved.</p>}
      {sp.stopped && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Stopped. Outside AI access is off and {sp.stopped} connection{sp.stopped === "1" ? "" : "s"} ended.</p>}

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Status</h2>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${cfg.enabled ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>{cfg.enabled ? "ON" : "OFF"}</span>
        </div>
        <p className="text-sm text-slate-600">Address to paste in the AI app: <span className="font-mono text-slate-900 break-all">{url}</span> <CopyLink text={url} label="Copy" /></p>
        <p className="text-sm text-slate-600">Tools: {Object.values(MCP_TOOLS).map((t) => t.title).join(", ")}. {open.length} open connection{open.length === 1 ? "" : "s"}, {today} lookup{today === 1 ? "" : "s"} in the last 24 hours.</p>
        <form action={stopEverythingAction}>
          <button className="w-full rounded-lg bg-red-600 px-3 py-3 text-sm font-semibold text-white hover:bg-red-700">Emergency stop: switch off and disconnect every AI</button>
        </form>
      </section>

      <form action={saveAgentSettingsAction} className={card}>
        <h2 className="font-semibold text-slate-900">Settings</h2>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="enabled" defaultChecked={cfg.enabled} className="h-5 w-5" /> <span><span className="font-medium">Allow outside AI apps</span> (master switch)</span></label>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-900">Who may connect an AI app</legend>
          <div className="grid max-h-64 gap-1 overflow-y-auto rounded-md border border-slate-200 p-2 sm:grid-cols-2">
            {users.filter((u) => ROLES_ALLOWED.includes(u.role.key)).map((u) => (
              <label key={u.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="user" value={u.id} defaultChecked={cfg.allowedUserIds.includes(u.id)} className="h-4 w-4" /> {u.name} <span className="text-xs text-slate-400">{u.role.name}</span></label>
            ))}
          </div>
          <p className="text-xs text-slate-500">Only Owners can connect for now. Nobody is ticked to start. Taking someone off ends their connections right away.</p>
        </fieldset>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="showContact" defaultChecked={cfg.showContact} className="mt-0.5 h-5 w-5" /> <span><span className="font-medium">Show customer phone numbers and emails</span><span className="block text-xs text-slate-500">On by default. Off: they show as ***-***-1234 and j***@***.com.</span></span></label>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="showNotes" defaultChecked={cfg.showNotes} className="mt-0.5 h-5 w-5" /> <span><span className="font-medium">Show notes and crew instructions</span><span className="block text-xs text-slate-500">Off: free text people typed is hidden, so a note can&apos;t slip instructions to the AI.</span></span></label>
        <label className="block text-sm"><span className="font-medium">Keep the activity log for</span> <input type="number" name="logRetentionDays" min={7} max={730} defaultValue={cfg.logRetentionDays} className="mx-1 w-20 rounded-md border border-slate-300 px-2 py-1" /> days</label>
        <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800">Save</button>
      </form>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Connections</h2>
        {!grants.length && <p className="text-sm text-slate-500">No AI app has connected yet.</p>}
        <ul className="divide-y divide-slate-100">
          {grants.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div>
                <p className="font-medium text-slate-900">{g.clientName} <span className="font-normal text-slate-500">· {nameOf.get(g.userId) ?? "removed user"}</span></p>
                <p className="text-xs text-slate-500">Reads: {g.scopes.map((a) => AREAS[a as Area]?.label ?? a).join(", ")} · connected {az(g.createdAt)} · last used {az(g.lastUsedAt)}</p>
                {g.revokedAt && <p className="text-xs text-red-700">{WHY[g.revokedWhy ?? ""] ?? "Ended"} {az(g.revokedAt)}</p>}
              </div>
              {!g.revokedAt && <form action={revokeGrantAction}><input type="hidden" name="grantId" value={g.id} /><button className={btn}>Disconnect</button></form>}
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Activity log</h2>
          <form className="flex flex-wrap gap-2 text-sm">
            <select name="who" defaultValue={sp.who ?? ""} className="rounded-md border border-slate-300 px-2 py-1"><option value="">Everyone</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            <select name="status" defaultValue={sp.status ?? ""} className="rounded-md border border-slate-300 px-2 py-1"><option value="">Any result</option><option value="ok">OK</option><option value="refused">Refused</option><option value="error">Error</option></select>
            <button className={btn}>Filter</button>
          </form>
        </div>
        {!calls.length && <p className="text-sm text-slate-500">Nothing yet.</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500"><tr><th className="py-1 pr-2">When</th><th className="pr-2">Who</th><th className="pr-2">App</th><th className="pr-2">Lookup</th><th className="pr-2">Asked</th><th className="pr-2">Rows</th><th>Result</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {calls.map((c) => (
                <tr key={c.id} className="align-top">
                  <td className="whitespace-nowrap py-1 pr-2">{az(c.createdAt)}</td>
                  <td className="pr-2">{c.userId ? nameOf.get(c.userId) ?? "removed" : ""}</td>
                  <td className="pr-2">{c.client}</td>
                  <td className="pr-2 font-mono">{c.tool}</td>
                  <td className="max-w-[14rem] break-words pr-2 font-mono text-slate-500">{c.input ? JSON.stringify(c.input) : ""}</td>
                  <td className="pr-2">{c.rows ?? ""}</td>
                  <td className={c.status === "ok" ? "text-green-700" : c.status === "refused" ? "text-amber-700" : "text-red-700"}>{c.status}{c.reason ? `: ${c.reason}` : ""} <span className="text-slate-400">{c.ms} ms</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
