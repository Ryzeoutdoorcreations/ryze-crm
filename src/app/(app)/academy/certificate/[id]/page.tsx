import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { teamRolesFor } from "@/lib/academy-server";
import { azDate } from "@/components/academy/ui";
import { PrintButton } from "@/components/academy/print-button";

/** A printable certificate. The person, Owner/Admin and their manager can open it. */
export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const c = await db.academyCertificate.findUnique({ where: { id }, include: { course: { select: { title: true, category: { select: { name: true } } } } } });
  if (!c) notFound();
  const user = await db.user.findUnique({ where: { id: c.userId }, select: { name: true, role: { select: { key: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (c.userId !== s.user.id && !(roles === null || (user && roles.includes(user.role.key)))) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/academy/certificates" className="text-sm text-violet-700">‹ Certificates</Link>
        <PrintButton />
      </div>
      <div className="relative overflow-hidden rounded-3xl border-[6px] border-double border-violet-700 bg-white px-6 py-10 text-center sm:px-12 sm:py-14">
        <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-violet-100" />
        <div className="pointer-events-none absolute -bottom-12 -right-12 h-48 w-48 rounded-full bg-cyan-100" />
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-14 w-auto" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.3em] text-violet-700">Ryze Academy</p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">Certificate of Completion</h1>
          <p className="mt-6 text-slate-500">This certifies that</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{user?.name ?? "Team member"}</p>
          <p className="mt-4 text-slate-500">has completed</p>
          <p className="mt-1 text-2xl font-semibold text-violet-800">{c.course.title}</p>
          <p className="text-sm text-slate-500">{c.course.category.name}</p>
          <p className="mt-6 text-slate-700">{azDate(c.issuedAt)}{c.score != null ? ` · Final quiz ${c.score}%` : ""}</p>
          <p className="mt-6 text-xs text-slate-400">Ryze Outdoor Creations · Chandler, Arizona · Certificate {c.id.slice(-8).toUpperCase()}</p>
        </div>
      </div>
    </div>
  );
}
