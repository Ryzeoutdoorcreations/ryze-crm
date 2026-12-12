import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { MARICOPA_CITIES, MAX_PULL } from "@/lib/mailers";
import { canEditMailers, canSeeMailers } from "./access";
import { NewList } from "./new-list";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

/** Mailer lists (David 2026-12-12): new-build homes to mail, see src/lib/mailers.ts. */
export default async function MailersPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeMailers(s)) redirect("/");
  const lists = await db.mailerList.findMany({ orderBy: { createdAt: "desc" },
    select: { id: true, name: true, source: true, code: true, mailedAt: true, pieces: true, createdAt: true, _count: { select: { homes: true } } } });
  const kept = lists.length ? await db.mailerHome.groupBy({ by: ["listId"], where: { excluded: false, listId: { in: lists.map((l) => l.id) } }, _count: true }) : [];
  const keptBy = new Map(kept.map((k) => [k.listId, k._count]));
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Phoenix" });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">Mailers</h1>
        <p className="text-sm text-slate-600">Find new-build homes with bare yards, pick the best ones, download the print file, and see who called in from it.</p>
      </header>

      {canEditMailers(s) && <NewList cities={MARICOPA_CITIES} year={new Date().getFullYear()} maxPull={MAX_PULL} />}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900">Lists <span className="font-normal text-slate-400">{lists.length}</span></h2>
        {lists.length ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {lists.map((l) => (
              <li key={l.id}>
                <Link href={`/mailers/${l.id}`} className="block rounded-xl border border-slate-200 bg-white p-3 hover:border-violet-300">
                  <p className="truncate font-semibold text-slate-900">{l.name}</p>
                  <p className="text-sm text-slate-600">{(keptBy.get(l.id) ?? 0).toLocaleString()} to mail of {l._count.homes.toLocaleString()} · code {l.code}</p>
                  <p className="text-xs text-slate-500">{l.source === "maricopa" ? "Maricopa County" : "CSV upload"} · made {day(l.createdAt)}
                    {l.mailedAt ? ` · mailed ${day(l.mailedAt)}` : " · not mailed yet"}</p>
                </Link>
              </li>))}
          </ul>
        ) : <p className="rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">No lists yet.</p>}
      </section>
      <p className="text-xs text-slate-400">Phoenix metro homes come from the Maricopa County Assessor&apos;s public parcel records (year built, value, lot size, deed date). Records can lag a few weeks behind move-ins.</p>
    </div>
  );
}
