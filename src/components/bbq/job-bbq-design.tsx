import { db } from "@/lib/db";
import { bbqChoices, kitchenProducts } from "@/lib/bbq";
import { bbqPalette, cleanBbq } from "@/lib/bbq-design";
import { BbqShowcase } from "./bbq-showcase";
import { BbqBuildSheet } from "./bbq-build-sheet";
import { chosenOption } from "@/lib/option-designs";

/** The job's 3D BBQ island / fire pit design for the crew: picture, choices, top-down plan and where each item goes. No prices. */
export async function JobBbqDesign({ jobId, quoteId }: { jobId: string; quoteId: string | null }) {
  if (!quoteId) return null;
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { approvedOptionId: true, options: { orderBy: { order: "asc" }, select: { id: true, selected: true, bbqDesign: true } },
    images: { where: { source: "bbq3d" }, select: { id: true, optionId: true }, orderBy: { createdAt: "desc" } } } });
  // the option the customer approved (each option has its own design, David 2026-12-15)
  const opt = q ? chosenOption(q.options, q.approvedOptionId, "bbq") : null;
  if (!q || !opt?.bbqDesign) return null;
  const design = cleanBbq(opt.bbqDesign);
  const pic = q.images.find((i) => i.optionId === opt.id);
  const [choices, kp] = await Promise.all([bbqChoices(), kitchenProducts(false)]);
  return (
    <section id="bbq-design" className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 scroll-mt-20">
      <h2 className="font-semibold text-slate-900">🍖 Outdoor kitchen design</h2>
      <BbqShowcase design={design} palette={bbqPalette(design, choices)} accessories={kp.accessories.map((a) => ({ ...a, price: 0 }))} forCrew
        imageUrl={pic ? `/jobs/${jobId}/image/${pic.id}` : null} />
      <details className="rounded-xl border border-slate-200 p-3" open>
        <summary className="cursor-pointer font-semibold text-slate-900">📐 Builder drawing (all measurements)</summary>
        <BbqBuildSheet design={design} accessories={kp.accessories} title="Outdoor kitchen · builder drawing" className="mt-3" />
      </details>
    </section>
  );
}
