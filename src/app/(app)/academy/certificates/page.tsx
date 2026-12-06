import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { azDate } from "@/components/academy/ui";

export default async function CertificatesPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  const certs = await db.academyCertificate.findMany({ where: { userId: s.user.id }, orderBy: { issuedAt: "desc" }, include: { course: { select: { title: true, emoji: true, category: { select: { name: true } } } } } });
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <h1 className="text-2xl font-bold text-slate-900">🏅 My certificates</h1>
      {certs.length ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {certs.map((c) => (
            <li key={c.id}><Link href={`/academy/certificate/${c.id}`} className="flex items-center gap-3 px-4 py-3.5">
              <span className="text-2xl" aria-hidden>{c.course.emoji}</span>
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{c.course.title}</span><span className="text-sm text-slate-500">{c.course.category.name} · {azDate(c.issuedAt)}{c.score != null ? ` · ${c.score}%` : ""}</span></span>
              <span aria-hidden className="text-slate-400">›</span>
            </Link></li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">Finish every lesson in a course (and its final quiz) to earn its certificate.</p>}
    </div>
  );
}
