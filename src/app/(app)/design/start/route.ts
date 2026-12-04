import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { EMPTY_DESIGN } from "@/lib/pergola-design";
import { EMPTY_BBQ } from "@/lib/bbq-design";

/**
 * Create menu on a customer page (David, 2026-12-04): "3D pergola" / "BBQ island or fire pit" open the Ryze Design Tool
 * with that client already picked, so "Link to a client" only asks which quote. GET /design/start?kind=pergola|bbq&customer=<id>.
 * The menu links here with a plain <a> (no prefetch), since opening it makes a new draft.
 */
export async function GET(req: Request) {
  const s = await requireAccess("quotes", "edit");
  const url = new URL(req.url);
  const bbq = url.searchParams.get("kind") === "bbq";
  const customerId = url.searchParams.get("customer") || null;
  if (customerId) await assertCustomer(s, customerId);
  const d = await db.pergolaDraft.create({ data: bbq
    ? { kind: "bbq", createdById: s.user.id, design: EMPTY_BBQ, title: "Outdoor kitchen", customerId }
    : { createdById: s.user.id, design: EMPTY_DESIGN, customerId } });
  redirect(`/design/${bbq ? "bbq" : "pergola"}/${d.id}`);
}
