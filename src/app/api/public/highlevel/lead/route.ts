/**
 * New leads from GoHighLevel (Meta lead ads, Google LSA, website forms). A GoHighLevel workflow's Webhook action posts here:
 *   POST /api/public/highlevel/lead?key=<shown on Settings > Integrations>
 * GoHighLevel sends its standard contact fields (contact_id, full_name, phone, email, address1, contact_source, attributionSource…).
 * Contacts RyzeOS made itself (source "RyzeOS", when texting someone) are ignored so they don't come back as leads.
 * The mapping lives in src/lib/highlevel-leads.ts (shared with "Check HighLevel for missed leads").
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { highlevelKeyOk } from "@/lib/customer-texts";
import { addGhlLead, ghlContactIdOf, ghlLeadSource, madeByRyzeos, type GhlBody } from "@/lib/highlevel-leads";
import { leadSourceId } from "@/lib/leads";

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!highlevelKeyOk(req.headers.get("x-ryze-key") ?? url.searchParams.get("key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  let b: GhlBody;
  try { b = (await req.json()) as GhlBody; } catch { return NextResponse.json({ error: "Send JSON" }, { status: 400 }); }
  if (madeByRyzeos(b)) return NextResponse.json({ ok: true, skipped: "Made by RyzeOS" });
  const contactId = ghlContactIdOf(b);
  const phone = String(b.phone ?? "").replace(/\D/g, "").slice(-10);
  const key = contactId || phone;
  if (!key) return handle(b);
  // HighLevel can post the same new contact twice at the same moment (two workflows, or a retry): one labelled Meta and one
  // GoHighLevel. Both used to pass the "already added" check before either was saved, making two customers and two alerts
  // (Yamilet Encinas, 2026-12-09). Now the second waits for the first to finish, then sees it's already there.
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"ryze-ghl-lead:" + key}))`;
      const since = new Date(Date.now() - 15 * 60_000);
      const recent = await db.customer.findFirst({ where: { createdAt: { gt: since },
        OR: [...(contactId ? [{ ghlContactId: contactId }] : []), ...(phone.length === 10 ? [{ phone: { endsWith: phone } }] : [])] }, select: { id: true } });
      if (recent) {
        await betterSource(recent.id, ghlLeadSource(b));
        return NextResponse.json({ ok: true, skipped: "Already added", customerId: recent.id });
      }
      return handle(b);
    }, { timeout: 30_000, maxWait: 30_000 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}

async function handle(b: GhlBody) {
  try {
    const res = await addGhlLead(b, { via: "webhook" });
    return NextResponse.json({ ok: true, customerId: res.customer.id, existingCustomer: res.duplicate, source: res.source });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}

/** The repeat says where the lead really came from (Meta, Google LSA…) while the first only said GoHighLevel: keep the better one. */
async function betterSource(customerId: string, source: string) {
  if (source === "GoHighLevel") return;
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { leadSource: { select: { name: true } } } });
  if (c?.leadSource && c.leadSource.name !== "GoHighLevel") return;
  const id = await leadSourceId(source);
  if (!id) return;
  await db.customer.update({ where: { id: customerId }, data: { leadSourceId: id } });
  await db.opportunity.updateMany({ where: { customerId, stage: { isWon: false, isLost: false }, OR: [{ leadSourceId: null }, { leadSource: { name: "GoHighLevel" } }] }, data: { leadSourceId: id } });
}
