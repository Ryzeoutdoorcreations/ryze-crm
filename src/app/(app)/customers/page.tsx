import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { customerScope } from "@/lib/scope";
import { ADDED_DIRECTLY, NOT_A_LEAD } from "@/lib/customer-status";
import { SimpleList, filterChips, shortDate, addressLine, type ListRow } from "@/components/simple-list";
import { PROPERTY_ORDER } from "@/lib/properties";

const PAGE = 50;
/** A job still in progress: in a production stage that isn't completed or cancelled. */
const OPEN_JOB: Prisma.JobWhereInput = { stage: { isWon: false, isLost: false }, serviceCall: { is: null } };
// (Service calls are left out: a past customer with an open service call is still a past customer.)
const LABEL: Record<string, string> = { active: "Active customers", past: "Past customers", lead: "Leads", archived: "Archived customers", dup: "Possible duplicates" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; status?: string; dup?: string; deleted?: string }> }) {
  const session = await requireAccess("customers");
  const sp = await searchParams;
  const { q = "", page = "1" } = sp;
  const status = sp.status ?? (sp.dup ? "dup" : "");
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  // Active = a job in progress right now (its production stage isn't completed or cancelled); Past = only finished jobs;
  // Lead = no job yet, except people put in with Add customer. Archived customers only show under their own chip, or when searched for by name (marked Archived).
  const byStatus: Prisma.CustomerWhereInput =
    status === "archived" ? { archived: true }
    : status === "active" ? { archived: false, jobs: { some: OPEN_JOB } }
    : status === "past" ? { archived: false, jobs: { some: {}, none: OPEN_JOB } }
    : status === "lead" ? { archived: false, jobs: { none: {} }, NOT: NOT_A_LEAD }
    : status === "dup" ? { tags: { has: "possible-duplicate" } }
    : term ? {} : { archived: false };
  const digits = term.replace(/\D/g, "");
  const where: Prisma.CustomerWhereInput = {
    isTest: false, mergedIntoId: null, AND: [customerScope(session), byStatus],
    ...(term ? { OR: [
      { displayName: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ phone: { contains: digits } }, { phone2: { contains: digits } }] : []),
      { billingStreet1: { contains: term, mode: "insensitive" } },
      { properties: { some: { OR: [{ street1: { contains: term, mode: "insensitive" } }, { city: { contains: term, mode: "insensitive" } }] } } },
    ] } : {}),
  };
  const [found, total] = await Promise.all([
    // "query": pick the 50 customers first, then look up their addresses and jobs. As one joined query Postgres worked those
    // out for every customer (19,000 since the Jobber migration) before keeping 50: 490 ms instead of 15.
    db.customer.findMany({ relationLoadStrategy: "query", where, orderBy: { updatedAt: "desc" }, skip: (p - 1) * PAGE, take: PAGE, select: {
      id: true, displayName: true, archived: true, tags: true, updatedAt: true, billingStreet1: true, billingCity: true,
      properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true } }, _count: { select: { jobs: true } }, jobs: { where: OPEN_JOB, take: 1, select: { id: true } },
      activities: { where: { type: ADDED_DIRECTLY }, take: 1, select: { id: true } },
      opportunities: { take: 1, orderBy: { updatedAt: "desc" }, select: { stage: { select: { name: true, color: true, isWon: true, isLost: true } } } } } }),
    db.customer.count({ where }),
  ]);
  const rows: ListRow[] = found.map((c) => {
    const stage = c.opportunities[0]?.stage;
    return {
      id: c.id, href: `/customers/${c.id}`, name: c.displayName,
      sub: [shortDate(c.updatedAt), addressLine(c.properties[0]) ?? addressLine({ street1: c.billingStreet1, city: c.billingCity })],
      // A lead in the sales pipeline shows its stage (e.g. "Rehash"), so reps see where it stands at a glance.
      status: c.archived ? { label: "Archived", dot: "gray" }
        : c.jobs.length ? { label: "Active", dot: "green" }
        : c._count.jobs ? { label: "Past", dot: "violet" }
        : stage && !stage.isWon && !stage.isLost ? { label: stage.name, dot: stage.color as `#${string}` }
        : !stage && c.activities.length ? { label: "Customer", dot: "violet" }
        : { label: "Lead", dot: "blue" },
      flag: c.tags.includes("possible-duplicate") ? "Duplicate?" : null,
    };
  });
  return (
    <SimpleList title="Customers" total={total} base="/customers" icon="person" term={term}
      add={can(session.perms, "customers", "create") && <Link href="/customers/new" className="shrink-0 rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white active:bg-violet-800">＋ Add customer</Link>}
      placeholder="Search name, phone, email or address" params={{ q: term, status }}
      chips={filterChips("status", status, [["active", "Active"], ["lead", "Lead"], ["past", "Past customers"], ["archived", "Archived"], ["dup", "Possible duplicates"]])}
      heading={term ? `Results (${total.toLocaleString()})` : LABEL[status] ?? "Recent customers"}
      top={sp.deleted ? <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{sp.deleted} was deleted. A copy is kept in the history.</p> : undefined}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No customers match that search." : "No customers here yet."} />
  );
}
