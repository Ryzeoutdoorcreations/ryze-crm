import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { pergolaChoices } from "@/lib/pergola";
import { EMPTY_DESIGN, cleanDesign } from "@/lib/pergola-design";
import { DraftDesigner } from "@/components/design/draft-designer";
import { linkPergolaDraft, openQuotesFor, savePergolaDraft, searchCustomers } from "../../actions";

export const metadata = { title: "Pergola designer" };

/** A pergola started from the Ryze Design Tool, before it belongs to a client. Once linked, it opens on the client's quote. */
export default async function DraftPergolaPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.pergolaDraft.findUnique({ where: { id }, select: { id: true, kind: true, design: true, createdById: true, quoteId: true, linkedAt: true } });
  if (!d || (d.createdById !== s.user.id && !can(s.perms, "quotes", "approve"))) notFound();
  if (d.kind === "bbq") redirect(`/design/bbq/${d.id}`);
  if (d.linkedAt && d.quoteId) redirect(`/quotes/${d.quoteId}/pergola`);
  const choices = await pergolaChoices();
  return (
    <div className="mx-auto max-w-7xl">
      <DraftDesigner initial={d.design ? cleanDesign(d.design) : EMPTY_DESIGN} choices={choices} readOnly={!can(s.perms, "quotes", "edit")}
        canCreate={can(s.perms, "quotes", "create")} save={savePergolaDraft.bind(null, d.id)} search={searchCustomers} quotesFor={openQuotesFor}
        link={linkPergolaDraft.bind(null, d.id)} />
    </div>
  );
}
