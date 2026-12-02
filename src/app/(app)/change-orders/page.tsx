import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { usd } from "@/lib/format";
import { SimpleList, filterChips, shortDate, type ListRow } from "@/components/simple-list";
import { CO_STATUS, canSeeChangeOrders, changeOrderScope } from "@/lib/change-orders";

const PAGE = 50;
const HEADING: Record<string, string> = { draft: "Drafts", waiting: "Waiting for signature", approved: "Signed", nojob: "Not linked to a job", todo: "Signed, work not done yet", void: "Voided" };

export default async function ChangeOrdersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeChangeOrders(session.perms)) redirect("/");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const byStatus: Prisma.ChangeOrderWhereInput = status === "waiting" ? { status: { in: ["sent", "viewed"] } }
    : status === "nojob" ? { jobId: null, status: { not: "void" } }
    : status === "todo" ? { status: "approved", doneAt: null }
    : status ? { status } : { status: { not: "void" } };
  const where: Prisma.ChangeOrderWhereInput = { AND: [changeOrderScope(session), byStatus,
    term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { lines: { some: { name: { contains: term, mode: "insensitive" } } } }, ...(Number(term) ? [{ number: Number(term) }, { job: { number: Number(term) } }] : [])] } : {}] };
  const [found, total] = await Promise.all([
    db.changeOrder.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (p - 1) * PAGE, take: PAGE, select: {
      id: true, number: true, title: true, status: true, total: true, createdAt: true, sentAt: true, approvedAt: true, doneAt: true, jobId: true,
      customer: { select: { displayName: true } }, job: { select: { number: true } }, _count: { select: { lines: true } } } }),
    db.changeOrder.count({ where }),
  ]);
  const rows: ListRow[] = found.map((c) => {
    const [label, dot] = CO_STATUS[c.status] ?? [c.status, "gray"];
    return { id: c.id, href: `/change-orders/${c.id}`, name: c.customer.displayName,
      sub: [`#${c.number} ${c.title}`, c.job ? `Job #${c.job.number}` : null, shortDate(c.approvedAt ?? c.sentAt ?? c.createdAt)],
      status: { label, dot }, right: usd(c.total),
      flag: !c.jobId && c.status !== "void" ? "No job linked" : c.status === "approved" && !c.doneAt ? "Work not done" : null };
  });
  return (
    <SimpleList title="Change orders" total={total} base="/change-orders" icon="change" term={term} placeholder="Search customer, item, title, CO # or job #"
      params={{ q: term, status }} chips={filterChips("status", status, [["waiting", "Waiting to sign"], ["todo", "Work not done"], ["approved", "Signed"], ["nojob", "No job linked"], ["draft", "Draft"], ["void", "Voided"]])}
      heading={term ? `Results (${total.toLocaleString()})` : HEADING[status] ?? "Recent change orders"}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No change orders match that search." : "No change orders here."}
      note={<>When a customer adds onto their project, open their page and tap <b>＋ New</b> under Change orders (or <b>＋ Change order</b> on the job).</>} />
  );
}
