import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { contractScope } from "@/lib/scope";
import { usd } from "@/lib/format";
import { SimpleList, filterChips, shortDate, addressLine, type ListRow, type Dot } from "@/components/simple-list";

const PAGE = 50;
const STATUS: Record<string, [string, Dot]> = { draft: ["Draft", "gray"], sent: ["Sent", "amber"], viewed: ["Opened", "amber"], signed: ["Signed", "green"], void: ["Voided", "gray"] };
const HEADING: Record<string, string> = { draft: "Drafts", waiting: "Waiting to be signed", signed: "Signed", void: "Voided" };

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireAccess("contracts");
  const { q = "", status = "", page = "1" } = await searchParams;
  const p = Math.max(1, Number(page) || 1);
  const term = q.trim();
  const where: Prisma.ContractWhereInput = { AND: [contractScope(session)],
    ...(status === "waiting" ? { status: { in: ["sent", "viewed"] } } : status ? { status } : {}),
    ...(term ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { customer: { displayName: { contains: term, mode: "insensitive" } } },
      { quote: { property: { street1: { contains: term, mode: "insensitive" } } } }, ...(Number(term) ? [{ number: Number(term) }] : [])] } : {}) };
  const [found, total] = await Promise.all([
    db.contract.findMany({ where, orderBy: { createdAt: "desc" }, skip: (p - 1) * PAGE, take: PAGE, select: {
      id: true, status: true, total: true, depositAmount: true, depositWaiver: true, createdAt: true, sentAt: true, signedAt: true,
      customer: { select: { displayName: true, properties: { take: 1, select: { street1: true, city: true } } } },
      quote: { select: { property: { select: { street1: true, city: true } } } },
      invoices: { select: { paid: true, status: true } } } }),
    db.contract.count({ where }),
  ]);
  const rows: ListRow[] = found.map((c) => {
    const [label, dot] = STATUS[c.status] ?? [c.status, "gray"];
    const paid = c.invoices.filter((i) => i.status !== "void").reduce((s, i) => s + Number(i.paid), 0);
    return { id: c.id, href: `/contracts/${c.id}`, name: c.customer.displayName,
      sub: [shortDate(c.signedAt ?? c.sentAt ?? c.createdAt), addressLine(c.quote.property ?? c.customer.properties[0])],
      status: { label, dot }, right: usd(c.total),
      flag: c.status === "signed" && paid <= 0 && Number(c.depositAmount) > 0 && c.depositWaiver !== "approved" ? "Deposit not paid" : null };
  });
  return (
    <SimpleList title="Contracts" total={total} base="/contracts" icon="contract" term={term} placeholder="Search customer, address, title or #"
      params={{ q: term, status }} chips={filterChips("status", status, [["waiting", "Waiting to sign"], ["signed", "Signed"], ["draft", "Draft"], ["void", "Voided"]])}
      heading={term ? `Results (${total.toLocaleString()})` : HEADING[status] ?? "Recent contracts"}
      rows={rows} page={p} pageSize={PAGE} empty={term ? "No contracts match that search." : "No contracts here."}
      note={<>A contract is made from an approved quote (open the quote and tap <b>Create contract</b>).</>} />
  );
}
