import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { teamRolesFor } from "@/lib/academy-server";
import { certificateName } from "@/lib/academy-program";
import { azDate } from "@/components/academy/ui";
import { PrintButton } from "@/components/academy/print-button";

/** A printable program certificate (e.g. Ryze 10-Step Sales Process Certification). ?u= lets a manager open a rep's. */
export default async function ProgramCertificatePage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ u?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const program = await db.academyProgram.findUnique({ where: { key } });
  if (!program) notFound();
  const userId = sp.u || s.user.id;
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, role: { select: { key: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (!user || (userId !== s.user.id && !(roles === null || roles.includes(user.role.key)))) notFound();
  const cert = await db.academyProgramCert.findUnique({ where: { userId_programId: { userId, programId: program.id } } });
  if (!cert) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/academy/certificates" className="text-sm text-violet-700">‹ Certificates</Link>
        <PrintButton />
      </div>
      <div className="relative overflow-hidden rounded-3xl border-[6px] border-double border-emerald-700 bg-white px-6 py-10 text-center sm:px-12 sm:py-14">
        <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-emerald-100" />
        <div className="pointer-events-none absolute -bottom-12 -right-12 h-48 w-48 rounded-full bg-violet-100" />
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-14 w-auto" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.3em] text-emerald-700">Ryze Academy</p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900 sm:text-4xl">{certificateName(program)}</h1>
          <p className="mt-6 text-slate-500">This certifies that</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{user.name}</p>
          <p className="mx-auto mt-4 max-w-lg text-slate-600">{program.key === "asm" ? `has completed every lesson, knowledge check and course assessment of ${program.title}, passed the required Onyx AI sales simulations and demonstrated practical competency to management.` : `has completed every lesson, knowledge check and step assessment of the ${program.title}, passed the comprehensive final assessment and demonstrated roleplay competency to management.`}</p>
          <p className="mt-6 text-slate-700">{azDate(cert.issuedAt)}{cert.finalScore != null && program.key !== "asm" ? ` · Final assessment ${cert.finalScore}%` : ""}</p>
          <p className="mt-6 text-xs text-slate-400">Ryze Outdoor Creations · Chandler, Arizona · Certificate {cert.id.slice(-8).toUpperCase()}</p>
        </div>
      </div>
    </div>
  );
}
