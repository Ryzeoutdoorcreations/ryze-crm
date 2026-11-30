import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { customerScope } from "@/lib/scope";
import { SimpleList, shortDate, addressLine, type Chip, type ListRow } from "@/components/simple-list";
import { COVERAGE, openNeedsVisit, openScheduled, serviceState, warrantyConfig } from "@/lib/warranty";

const PAGE = 50;
const HEADINGS: Record<string, string> = { open: "Open service calls", needs: "Needs scheduling", scheduled: "Scheduled", warranty: "Warranty (no charge)",
  billable: "Billable", done: "Fixed", cancelled: "Cancelled", all: "All service calls" };

/** Service calls: warranty claims and paid repairs on finished projects. */
export default async function ServicePage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; page?: string }> }) {
  const session = await requireAccess("warranty");
  const { q = "", show = "open", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const scope: Prisma.ServiceCallWhereInput = { customer: { isTest: false, AND: [customerScope(session)] } };
  const filter: Record<string, Prisma.ServiceCallWhereInput> = {
    open: { status: "open" }, needs: openNeedsVisit, scheduled: openScheduled,
    warranty: { status: "open", coverage: "warranty" }, billable: { status: "open", coverage: "billable" },
    done: { status: "done" }, cancelled: { status: "cancelled" }, all: {},
  };
  const where: Prisma.ServiceCallWhereInput = { ...scope, AND: [filter[show] ?? filter.open,
    ...(term ? [{ OR: [{ issue: { contains: term, mode: "insensitive" as const } }, { customer: { displayName: { contains: term, mode: "insensitive" as const } } },
      { job: { property: { street1: { contains: term, mode: "insensitive" as const } } } }, ...(Number(term) ? [{ number: Number(term) }] : [])] }] : [])] };
  const [calls, total, counts, cfg] = await Promise.all([
    db.serviceCall.findMany({ where, orderBy: show === "done" || show === "cancelled" ? { closedAt: "desc" } : { createdAt: "asc" }, skip: (p - 1) * PAGE, take: PAGE,
      include: { customer: { select: { displayName: true } }, job: { select: { property: { select: { street1: true, city: true } },
        visits: { select: { startAt: true, completedAt: true } } } } } }),
    db.serviceCall.count({ where }),
    Promise.all(["open", "needs", "scheduled", "warranty", "billable"].map((k) => db.serviceCall.count({ where: { ...scope, ...filter[k] } }))),
    warrantyConfig(),
  ]);
  const rows: ListRow[] = calls.map((c) => {
    const st = serviceState(c);
    return {
      id: c.id, href: `/service/${c.id}`, name: c.customer.displayName, icon: "service",
      sub: ["at" in st && st.at ? `Visit ${shortDate(st.at)}` : `#${c.number} · ${shortDate(c.createdAt)}`, c.issue.split("\n")[0],
        cfg.terms.find((t) => t.key === c.category)?.label.replace(/ \(.*\)$/, ""), addressLine(c.job.property)],
      status: { label: st.label, dot: st.dot },
      flag: c.status === "open" && c.coverage !== "warranty" ? (c.coverage === "billable" ? "Billable" : COVERAGE.check) : null,
    };
  });
  const chip = (key: string, label: string, count?: number): Chip => ({ key, label, count, on: show === key, set: { show: key }, unset: { show: key === "open" ? "all" : "open" } });
  const chips: Chip[] = [chip("open", "Open", counts[0]), chip("needs", "Needs scheduling", counts[1]), chip("scheduled", "Scheduled", counts[2]),
    chip("warranty", "Warranty", counts[3]), chip("billable", "Billable", counts[4]), chip("done", "Fixed"), chip("cancelled", "Cancelled"), chip("all", "All")];
  const top = can(session.perms, "warranty", "create") ? (
    <Link href="/service/new" className="flex items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white active:bg-violet-800">+ New service call</Link>
  ) : null;
  return (
    <SimpleList title="Service calls" total={total} base="/service" icon="service" term={term} placeholder="Search customer, address, problem or #"
      params={{ q: term, show }} chips={chips} top={top} heading={term ? `Results (${total})` : HEADINGS[show] ?? HEADINGS.open}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No service calls match that search." : show === "open" ? "No open service calls. Nice!" : "Nothing here."}
      note={<>Warranty lengths and the assessment fee are in <Link href="/settings/warranty" className="text-violet-700 hover:underline">Settings › Warranty</Link>. Open calls also show in the Service Calls column of the <Link href="/production" className="text-violet-700 hover:underline">production board</Link>.</>} />
  );
}
