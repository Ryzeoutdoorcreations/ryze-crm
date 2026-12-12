import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { phone as fmtPhone } from "@/lib/format";
import { conversationUrl, seesUnknownTexts, textCustomerScope, textSyncStatus, textsAllowed } from "@/lib/customer-texts";
import { TextsLive } from "@/components/texts-live";
import { textingReady } from "@/lib/texting";

export const dynamic = "force-dynamic";

const when = (d: Date) => {
  const day = (x: Date) => x.toLocaleDateString("en-US", { timeZone: "America/Phoenix" });
  return day(d) === day(new Date()) ? d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" });
};

/** Texts inbox: every conversation this person can see, unread first. */
export default async function TextsPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!textsAllowed(s.perms)) redirect("/");
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const unknown = seesUnknownTexts(s.perms);
  const digits = q.replace(/\D/g, "");
  const recent = await db.textMessage.findMany({
    where: { AND: [
      { OR: [{ customer: { mergedIntoId: null, ...textCustomerScope(s) } }, ...(unknown ? [{ customerId: null }] : [])] },
      ...(q ? [{ OR: [{ customer: { displayName: { contains: q, mode: "insensitive" as const } } }, { body: { contains: q, mode: "insensitive" as const } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }] : []),
      ...(sp.show === "unknown" ? [{ customerId: null }] : []),
    ] },
    select: { customerId: true, phone: true, direction: true, body: true, mediaUrls: true, sentAt: true, readAt: true, customer: { select: { displayName: true } } },
    orderBy: { sentAt: "desc" }, take: 600 });
  const ready = await textingReady();
  const { sync } = ready && unknown ? await textSyncStatus() : { sync: null };
  const mins = sync ? Math.round((Date.now() - sync.at) / 60_000) : null;
  const threads = new Map<string, { last: (typeof recent)[number]; unread: number }>();
  for (const m of recent) {
    const k = m.customerId ?? `n:${m.phone}`;
    const t = threads.get(k) ?? { last: m, unread: 0 };
    if (m.direction === "in" && !m.readAt) t.unread++;
    threads.set(k, t);
  }
  const list = [...threads.values()];
  const unreadList = list.filter((t) => t.unread);
  const rest = sp.show === "unread" ? [] : list.filter((t) => !t.unread);
  const chip = (key: string | undefined, label: string) => (
    <Link href={key ? `/texts?show=${key}` : "/texts"} className={`rounded-full border px-3 py-1 text-sm ${sp.show === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{label}</Link>);
  const Row = ({ t }: { t: (typeof list)[number] }) => (
    <li><Link href={conversationUrl(t.last)} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.unread ? "bg-violet-600" : "bg-transparent"}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2"><span className={`truncate ${t.unread ? "font-bold" : "font-semibold"} text-slate-900`}>{t.last.customer?.displayName ?? `Unknown · ${fmtPhone(t.last.phone)}`}</span>
          <span className="ml-auto shrink-0 text-xs text-slate-500">{when(t.last.sentAt)}</span></span>
        <span className={`block truncate text-sm ${t.unread ? "text-slate-800" : "text-slate-500"}`}>{t.last.direction === "out" ? "You: " : ""}{t.last.body || (t.last.mediaUrls.length ? "Picture" : "")}</span>
      </span>
      {t.unread > 0 && <span className="shrink-0 rounded-full bg-violet-600 px-2 text-xs font-bold leading-5 text-white">{t.unread}</span>}
    </Link></li>);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-bold">Texts</h1>
        {!ready && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">GoHighLevel not connected</span>}
        {ready && sync && sync.ok && mins! < 10 && <span className="text-xs text-slate-500">Up to date with GoHighLevel{mins! >= 1 ? ` (${mins} min ago)` : ""}</span>}</div>
      {ready && <TextsLive />}
      {ready && unknown && (!sync || !sync.ok || mins! >= 10) && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {!sync ? "RyzeOS hasn't checked GoHighLevel for texts yet. It will in a moment."
            : !sync.ok ? `RyzeOS couldn't read texts from GoHighLevel: ${sync.error ?? "unknown error"}. See Settings → Integrations → HighLevel.`
            : `RyzeOS last checked GoHighLevel for texts ${mins} min ago.`}
        </p>)}
      <form className="flex gap-2"><input name="q" defaultValue={q} placeholder="Search name, number or message" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base" />
        {sp.show && <input type="hidden" name="show" value={sp.show} />}</form>
      <div className="flex flex-wrap gap-2">{chip(undefined, "All")}{chip("unread", "Unread")}{unknown && chip("unknown", "Unknown numbers")}</div>
      {unreadList.length > 0 && <section><h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">Unread <span className="font-normal text-slate-400">{unreadList.length}</span></h2>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{unreadList.map((t) => <Row key={t.last.customerId ?? t.last.phone} t={t} />)}</ul></section>}
      {rest.length > 0 && <section><h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">{unreadList.length ? "Earlier" : "Recent"}</h2>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{rest.map((t) => <Row key={t.last.customerId ?? t.last.phone} t={t} />)}</ul></section>}
      {!list.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{q || sp.show ? "No texts match." : "No texts yet. Texts with customers show here, and on each customer's page."}</p>}
    </div>
  );
}
