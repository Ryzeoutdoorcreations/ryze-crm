import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { canManagePaperwork, loadPacket } from "@/lib/onboarding";
import { PacketEditor } from "@/components/onboarding/packet-editor";

/** Edit a packet: its steps, questions, who fills what, and which roles get it. */
export default async function EditPacket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { user } = await requireAccess("settings");
  if (!canManagePaperwork(user.role.key)) redirect("/settings");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [p, roles] = await Promise.all([loadPacket(id), db.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true } })]);
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href="/settings/onboarding" className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1 py-1 text-sm font-medium text-violet-700 hover:underline"><span aria-hidden className="text-lg leading-none">‹</span> Onboarding paperwork</Link>
      {sp.new && <p className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">RyzeOS found {p.layout.fields.length} boxes in {p.pageCount} pages. Check the questions below: give them clear names, merge ones that ask the same thing (&quot;Same answer as&quot;), and set what RyzeOS fills in. Then preview it and turn it on.</p>}
      <PacketEditor packet={{ id: p.id, name: p.name, roleKeys: p.roleKeys, active: p.active, pageCount: p.pageCount, pageSizes: p.pageSizes, layout: p.layout, v: p.updatedAt.getTime() }} roles={roles.filter((r) => r.key !== "owner")} />
    </div>
  );
}
