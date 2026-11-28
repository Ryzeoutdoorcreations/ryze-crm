import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import { signContract } from "@/lib/contracts";
import { ContractBody } from "@/components/contract-body";
import { SignForm } from "./sign-form";

// Public signing page for a contract. No login; the unguessable token is the key.

async function sign(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const h = await headers();
  try {
    await signContract(token, { name: String(formData.get("name") ?? ""), signature: String(formData.get("signature") ?? ""),
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, agent: h.get("user-agent") });
  } catch {
    redirect(`/c/${token}?error=1`);
  }
  redirect(`/c/${token}`);
}

export default async function PublicContract({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const c = await db.contract.findUnique({ where: { publicToken: token }, include: { customer: true, quote: { include: { property: true } } } });
  if (!c || c.status === "draft") notFound();
  if (!c.viewedAt) {
    await db.contract.update({ where: { id: c.id }, data: { viewedAt: new Date(), status: c.status === "sent" ? "viewed" : c.status } });
    await db.activity.create({ data: { type: "contract_viewed", body: `Customer opened contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId } });
  }
  const p = c.quote.property;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <header>
          <p className="text-xs font-semibold tracking-widest text-violet-700 uppercase">Ryze Outdoor Creations</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Contract #{c.number}: {c.title}</h1>
          <p className="text-sm text-slate-600 mt-1">For {c.customer.displayName}{p?.street1 && ` · ${p.street1}, ${p.city ?? ""}`} · {date(c.sentAt ?? c.createdAt)}</p>
        </header>
        {c.status === "signed" && <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-green-900">Thank you, {c.signerName}! You signed this contract on {date(c.signedAt)}. We&apos;ll be in touch about your deposit and schedule.</div>}
        {c.status === "void" && <div className="rounded-lg bg-slate-100 border border-slate-200 p-4">This contract is no longer active. Please contact us.</div>}
        {error && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">Please type your name, sign in the box and tick the agreement to sign.</div>}
        <article className="bg-white rounded-xl border border-slate-200 p-5"><ContractBody c={c} /></article>
        {["sent", "viewed"].includes(c.status) && <SignForm action={sign} token={token} />}
      </div>
    </main>
  );
}
