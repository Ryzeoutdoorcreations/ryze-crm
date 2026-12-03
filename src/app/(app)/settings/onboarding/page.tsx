import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { canManagePaperwork } from "@/lib/onboarding";
import { cleanLayout, isSign } from "@/lib/onboarding-layout";
import { PacketUpload } from "@/components/onboarding/packet-upload";
import { deletePacket, reopenPaperwork, remindPaperwork, sendPaperwork, skipPaperwork, togglePacket } from "./actions";

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const tabCls = (on: boolean) => `rounded-full px-4 py-2 text-sm font-medium ${on ? "bg-violet-700 text-white" : "bg-white text-slate-700 border border-slate-200"}`;

/** Settings > Onboarding paperwork: the packets new teammates sign before RyzeOS opens, and who has done theirs. */
export default async function OnboardingSettings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  const { user: me } = await requireAccess("settings");
  if (!canManagePaperwork(me.role.key)) redirect("/settings");
  const sp = await searchParams;
  const tab = sp.tab === "people" ? "people" : "packets";
  const [packets, roles, subs, people] = await Promise.all([
    db.onboardingPacket.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, roleKeys: true, active: true, pageCount: true, layout: true, updatedAt: true, _count: { select: { submissions: true } } } }),
    db.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true } }),
    db.onboardingSubmission.findMany({ orderBy: [{ createdAt: "desc" }], take: 300, select: { id: true, status: true, step: true, startedAt: true, completedAt: true, skippedAt: true, skipReason: true, remindedAt: true, createdAt: true,
      user: { select: { id: true, name: true, email: true, mustChangePassword: true, active: true, role: { select: { name: true } } } }, packet: { select: { name: true, layout: true, pageCount: true } } } }),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
  ]);
  const roleName = (k: string) => roles.find((r) => r.key === k)?.name ?? k;
  const waiting = subs.filter((s) => s.status === "pending"), done = subs.filter((s) => s.status === "done"), skipped = subs.filter((s) => s.status === "skipped");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Onboarding paperwork</h1>
        <p className="text-sm text-slate-500">New teammates fill out and e-sign their packet the first time they sign in. Nothing else in RyzeOS opens until it&apos;s done.</p>
      </header>
      {sp.ok && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <nav className="flex gap-2">
        <Link href="/settings/onboarding" className={tabCls(tab === "packets")}>Packets</Link>
        <Link href="/settings/onboarding?tab=people" className={tabCls(tab === "people")}>People{waiting.length ? ` · ${waiting.length} waiting` : ""}</Link>
      </nav>

      {tab === "packets" && (
        <>
          <div className="space-y-3">
            {packets.map((p) => {
              const l = cleanLayout(p.layout, p.pageCount);
              const asks = l.fields.filter((f) => f.fill === "hire" && !isSign(f)).length, signs = l.fields.filter(isSign).length;
              return (
                <section key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900">{p.name} <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-medium ${p.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{p.active ? "On" : "Off"}</span></h2>
                      <p className="text-sm text-slate-600">For: {p.roleKeys.length ? p.roleKeys.map(roleName).join(", ") : <span className="text-amber-700">no role picked yet</span>}</p>
                      <p className="text-xs text-slate-500">{p.pageCount} pages · {l.sections.length} steps · {asks} questions · {signs} signatures · {p._count.submissions} sent</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/settings/onboarding/${p.id}`} className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">Edit</Link>
                      <a href={`/onboarding?preview=${p.id}`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Preview</a>
                      <form action={togglePacket}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="active" value={p.active ? "0" : "1"} />
                        <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">{p.active ? "Turn off" : "Turn on"}</button></form>
                      {p._count.submissions === 0 && (
                        <details className="confirm-pop">
                          <summary className="cursor-pointer rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">Delete</summary>
                          <form action={deletePacket} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                            <input type="hidden" name="id" value={p.id} />
                            <p className="font-semibold text-slate-900">Delete {p.name}?</p>
                            <p className="mt-1 text-slate-600">Nobody has been sent it yet. This can&apos;t be undone.</p>
                            <button className="mt-4 w-full rounded-xl bg-red-600 py-2.5 font-medium text-white">Delete packet</button>
                          </form>
                        </details>)}
                    </div>
                  </div>
                </section>);
            })}
            {!packets.length && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-500">No packets yet. Upload one below.</p>}
          </div>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Add a packet</h2>
            <p className="text-sm text-slate-600">Upload the PDF (for example the Brand Ambassador agreement). RyzeOS finds its fill-in boxes and signature lines and turns them into questions; you can rename, combine and arrange them before turning it on.</p>
            <div className="mt-3"><PacketUpload roles={roles} /></div>
          </section>
        </>
      )}

      {tab === "people" && (
        <>
          <Group title="Waiting" empty="Nobody is waiting on paperwork.">
            {waiting.map((s) => {
              const steps = cleanLayout(s.packet.layout, s.packet.pageCount).sections.length + 2;
              return (
                <Row key={s.id} id={s.id} name={s.user.name} sub={`${s.user.role.name} · ${s.packet.name}`}
                  status={s.user.mustChangePassword ? "Hasn't signed in yet" : s.startedAt ? `On step ${Math.min(s.step + 1, steps)} of ${steps}` : "Signed in, not started"}
                  note={s.remindedAt ? `Reminded ${when(s.remindedAt)}` : `Sent ${when(s.createdAt)}`} tone="amber">
                  <form action={remindPaperwork}><input type="hidden" name="id" value={s.id} /><button className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Send reminder</button></form>
                  <details className="confirm-pop">
                    <summary className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Skip</summary>
                    <form action={skipPaperwork} className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                      <input type="hidden" name="id" value={s.id} />
                      <p className="font-semibold text-slate-900">Let {s.user.name} in without the paperwork?</p>
                      <p className="text-slate-600">Use this if they already signed on paper. It&apos;s noted with your name, and you can reopen it later.</p>
                      <input name="reason" placeholder="Why (e.g. signed on paper 12/3)" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                      <button className="w-full rounded-xl bg-violet-700 py-2.5 font-medium text-white">Skip paperwork</button>
                    </form>
                  </details>
                </Row>);
            })}
          </Group>
          <Group title="Signed" empty="No signed paperwork yet.">
            {done.map((s) => (
              <Row key={s.id} id={s.id} name={s.user.name} sub={`${s.user.role.name} · ${s.packet.name}`} status={`Signed ${s.completedAt ? when(s.completedAt) : ""}`} tone="green">
                <a href={`/api/onboarding/signed/${s.id}`} target="_blank" rel="noreferrer" className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">Open PDF</a>
                <a href={`/api/onboarding/signed/${s.id}?download=1`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Download</a>
              </Row>))}
          </Group>
          {skipped.length > 0 && (
            <Group title="Skipped" empty="">
              {skipped.map((s) => (
                <Row key={s.id} id={s.id} name={s.user.name} sub={`${s.user.role.name} · ${s.packet.name}`} status={`Skipped ${s.skippedAt ? when(s.skippedAt) : ""}`} note={s.skipReason ?? undefined} tone="slate">
                  <form action={reopenPaperwork}><input type="hidden" name="id" value={s.id} /><button className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Reopen</button></form>
                </Row>))}
            </Group>)}
          {packets.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-semibold text-slate-900">Send paperwork to someone who already has a login</h2>
              <p className="text-sm text-slate-600">New logins get their role&apos;s packet automatically. Use this for people added before, or a different packet.</p>
              <form action={sendPaperwork} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <select name="userId" required className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Who…</option>{people.filter((u) => u.id !== me.id).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role.name})</option>)}</select>
                <select name="packetId" required className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">{packets.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (off)"}</option>)}</select>
                <button className="rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white">Send</button>
              </form>
            </section>)}
          <p className="text-xs text-slate-500">Signed copies hold SSNs and bank details, so they&apos;re stored encrypted and only Owners and Admins can open them. Each opening is recorded.</p>
        </>
      )}
    </div>
  );
}

function Group({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section>
      <h2 className="mb-2 font-semibold text-slate-900">{title}</h2>
      {children.length ? <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">{children}</div>
        : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">{empty}</p>}
    </section>
  );
}

function Row({ id, name, sub, status, note, tone, children }: { id: string; name: string; sub: string; status: string; note?: string; tone: "amber" | "green" | "slate"; children: React.ReactNode }) {
  const dot = tone === "amber" ? "bg-amber-500" : tone === "green" ? "bg-emerald-500" : "bg-slate-400";
  return (
    <div id={`p-${id}`} className="flex flex-wrap items-center gap-3 p-4 target:bg-violet-50">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900">{name}</p>
        <p className="truncate text-sm text-slate-500">{sub}</p>
        <p className="text-sm text-slate-700">{status}{note ? <span className="text-slate-500"> · {note}</span> : null}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
