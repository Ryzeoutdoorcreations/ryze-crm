import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { jobScope } from "@/lib/scope";
import { PO_STATUS } from "@/lib/purchasing";
import { SimpleList, shortDate, type Chip, type Dot, type ListRow } from "@/components/simple-list";

const PAGE = 50;
const DOTS: Record<string, Dot> = { draft: "amber", sent: "blue", received: "green", will_call: "green", issue: "red", cancelled: "gray" };
const TABS = [["open", "To send", ["draft"]], ["sent", "Waiting on delivery", ["sent", "issue"]], ["received", "Delivered", ["received", "will_call"]]] as const;

/** Every purchase order, for the project manager: what still needs sending, and what's on its way. */
export default async function PurchaseOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; vendor?: string; q?: string; page?: string }> }) {
  const session = await requireAccess("purchasing");
  const { tab = "", vendor = "", q = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  // Pergola POs drafted at signing have no job yet, so only scope by job when there's a scope to apply.
  const scope = jobScope(session);
  const base: Prisma.PurchaseOrderWhereInput = Object.keys(scope).length ? { job: { AND: [scope] } } : {};
  const status = TABS.find(([k]) => k === tab)?.[2];
  const where: Prisma.PurchaseOrderWhereInput = { ...base, ...(vendor ? { vendorId: vendor } : {}), ...(status ? { status: { in: [...status] } } : {}),
    ...(term ? { OR: [{ job: { customer: { displayName: { contains: term, mode: "insensitive" } } } }, { vendor: { name: { contains: term, mode: "insensitive" } } },
      { pergolaInstall: { customer: { displayName: { contains: term, mode: "insensitive" } } } },
      { job: { property: { street1: { contains: term, mode: "insensitive" } } } },
      ...(Number(term) ? [{ number: Number(term) }, { job: { number: Number(term) } }] : [])] } : {}) };
  const [pos, total, counts, vendors, waiting] = await Promise.all([
    db.purchaseOrder.findMany({ where, skip: (p - 1) * PAGE, take: PAGE,
      // "To send" puts the soonest-needed first; everything else shows the newest first.
      orderBy: tab === "open" ? [{ neededBy: { sort: "asc", nulls: "last" } }, { number: "asc" }] : { number: "desc" }, select: {
        id: true, number: true, status: true, neededBy: true, sentAt: true, receivedAt: true, createdAt: true,
        vendor: { select: { name: true } }, job: { select: { number: true, customer: { select: { displayName: true } } } },
        pergolaInstall: { select: { customer: { select: { displayName: true } } } } } }),
    db.purchaseOrder.count({ where }),
    db.purchaseOrder.groupBy({ by: ["status"], where: { ...base, ...(vendor ? { vendorId: vendor } : {}) }, _count: true }),
    db.vendor.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // Jobs in Materials Pending that don't have a PO yet (moved there before vendors were set up, for example).
    db.job.findMany({ where: { stage: { key: "materials_pending" }, purchaseOrders: { none: { pergolaInstallId: null } }, AND: [jobScope(session)] }, take: 50,
      select: { id: true, number: true, customer: { select: { displayName: true } } } }),
  ]);
  const today = new Date();
  const rows: ListRow[] = pos.map((po) => {
    const late = po.status === "draft" && po.neededBy && po.neededBy < today;
    const when = po.status === "received" || po.status === "will_call" ? `${po.status === "received" ? "Delivered" : "Will call"} ${shortDate(po.receivedAt ?? po.createdAt)}`
      : po.neededBy ? `Needed ${shortDate(po.neededBy)}` : po.status === "sent" && po.sentAt ? `Sent ${shortDate(po.sentAt)}` : shortDate(po.createdAt);
    return { id: po.id, href: `/purchase-orders/${po.id}`, name: po.job?.customer.displayName ?? po.pergolaInstall?.customer.displayName ?? "No customer",
      sub: [when, po.vendor?.name ?? "No vendor picked", ...(po.pergolaInstall ? ["Pergola"] : [])],
      status: { label: PO_STATUS[po.status as keyof typeof PO_STATUS] ?? po.status, dot: DOTS[po.status] ?? "gray" },
      right: `PO #${po.number}`, flag: late ? "Late" : po.status === "issue" ? "Short / damaged" : !po.vendor ? "Pick a vendor" : null };
  });
  const n = (s: readonly string[]) => counts.filter((c) => s.includes(c.status)).reduce((a, c) => a + c._count, 0);
  const chips: Chip[] = [
    ...TABS.map(([k, label, s]) => ({ key: `tab:${k}`, label, count: n(s), on: tab === k, set: { tab: k }, unset: { tab: "" } })),
    ...vendors.map((v) => ({ key: `vendor:${v.id}`, label: v.name, on: vendor === v.id, set: { vendor: v.id }, unset: { vendor: "" } })),
  ];
  const banner = waiting.length > 0 && (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">In Materials Pending with no purchase order yet:</p>
      <p className="mt-1">{waiting.map((j, i) => <span key={j.id}>{i > 0 && ", "}<Link href={`/jobs/${j.id}#purchase-orders`} className="underline">#{j.number} {j.customer.displayName}</Link></span>)}</p>
    </div>
  );
  const tabName = TABS.find(([k]) => k === tab)?.[1];
  const vendorName = vendors.find((v) => v.id === vendor)?.name;
  return (
    <SimpleList title="Purchase orders" total={total} base="/purchase-orders" icon="po" term={term} placeholder="Search customer, vendor or PO #"
      params={{ q: term, tab, vendor }} chips={chips} top={banner || undefined}
      heading={term ? `Results (${total.toLocaleString()})` : [tabName ?? "Recent purchase orders", vendorName].filter(Boolean).join(" · ")}
      rows={rows} page={p} pageSize={PAGE}
      empty={term ? "No purchase orders match that search." : tab === "open" ? "Nothing to send. POs are drafted when a job moves to Materials Pending." : "None here."}
      note={<>Vendors and what each product is ordered from: <Link href="/settings/vendors" className="text-violet-700 hover:underline">Vendors &amp; materials</Link>.</>} />
  );
}
