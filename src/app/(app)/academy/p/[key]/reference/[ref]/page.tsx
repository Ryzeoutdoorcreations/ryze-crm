import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canManageAcademy } from "@/lib/academy-server";
import { programFor, referenceFor } from "@/lib/academy-program";
import { Rich } from "@/components/academy/rich";
import { DiscountCalculator } from "@/components/academy/discount-calculator";
import { ComparisonWorksheet } from "@/components/academy/comparison-worksheet";
import { PrintButton } from "@/components/academy/print-button";

/** One Quick Reference resource. */
export default async function ReferencePage({ params }: { params: Promise<{ key: string; ref: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { key, ref } = await params;
  const program = await programFor(s, key);
  if (!program) notFound();
  const r = await referenceFor(program, ref);
  if (!r) notFound();
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <div className="flex items-center justify-between print:hidden">
        <Link href={`/academy/p/${program.key}/reference`} className="text-sm text-violet-700">‹ Quick Reference</Link>
        {r.kind === "text" && <PrintButton />}
      </div>
      <h1 className="text-2xl font-bold text-slate-900"><span aria-hidden>{r.emoji}</span> {r.title}</h1>
      {r.kind === "discount_calculator" ? (
        <>
          {r.body && <p className="text-slate-600">{r.body}</p>}
          <DiscountCalculator />
          <Link href={`/academy/p/${program.key}/reference/discount-policy`} className="block text-center text-sm font-semibold text-violet-700">Read the Discount Authorization Policy ›</Link>
        </>
      ) : r.kind === "comparison_worksheet" ? (
        <>{r.body && <p className="text-slate-600">{r.body}</p>}<ComparisonWorksheet /></>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"><Rich text={r.body} /></div>
      )}
      {canManageAcademy(s.user.role.key) && <Link href={`/academy/p/${program.key}/manage#r-${r.id}`} className="block text-center text-sm font-semibold text-violet-700 print:hidden">✏️ Edit</Link>}
    </div>
  );
}
