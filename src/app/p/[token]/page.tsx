import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { phone as fmtPhone } from "@/lib/format";
import { READY } from "@/lib/photos";
import { PublicGallery } from "@/components/photos/public-gallery";

// The customer's photo page: the photos and videos the team picked (★ on the customer's Photos tab). No login; the token is the key.
export const metadata: Metadata = { title: "Your project photos", robots: { index: false, follow: false } };

const ORDER = ["after", "during", "before", "site_survey", "issue"];
const HEADINGS: Record<string, string> = { after: "Finished", during: "In progress", before: "Before", site_survey: "Before", issue: "Notes" };

export default async function PhotoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await db.photoShare.findUnique({ where: { token }, include: { customer: { select: { displayName: true, firstName: true } } } });
  const [phone, address] = await Promise.all([getSetting("company.phone"), getSetting("company.address")]);
  const shell = (body: React.ReactNode) => (
    <main className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="h-10 w-auto" />
          {phone && <a href={`tel:${String(phone).replace(/\D/g, "")}`} className="ml-auto text-sm font-medium text-violet-700">{fmtPhone(String(phone))}</a>}
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-6">{body}</div>
      <footer className="px-4 pb-8 text-center text-xs text-slate-400">Ryze Outdoor Creations{address ? ` · ${address}` : ""}</footer>
    </main>
  );
  if (!share || share.revokedAt) return shell(<p className="rounded-xl bg-white p-6 text-center text-slate-600">This photo page isn&apos;t available anymore. Call us and we&apos;ll send a new link.</p>);
  if (!share.viewedAt) await db.photoShare.update({ where: { id: share.id }, data: { viewedAt: new Date() } }).catch(() => {});
  const rows = await db.jobPhoto.findMany({ where: { customerId: share.customerId, shared: true, ...READY }, orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, phase: true, caption: true, kind: true, markedUp: true, requirement: { select: { name: true } } } });
  const groups = new Map<string, typeof rows>();
  for (const r of [...rows].sort((a, b) => ORDER.indexOf(a.phase) - ORDER.indexOf(b.phase))) {
    const h = HEADINGS[r.phase] ?? "Photos";
    groups.set(h, [...(groups.get(h) ?? []), r]);
  }
  const name = share.customer.firstName || share.customer.displayName.split(" ")[0];
  return shell(<>
    <h1 className="text-2xl font-bold text-slate-900">{name ? `${name}, here are your project photos` : "Your project photos"}</h1>
    <p className="mt-1 text-sm text-slate-500">Tap a photo to see it full size.</p>
    {rows.length ? (
      <PublicGallery token={token} groups={[...groups].map(([title, list]) => ({ title, items: list.map((p) => ({ id: p.id, video: p.kind === "video", caption: p.caption ?? p.requirement?.name ?? null, v: p.markedUp ? 2 : 1 })) }))} />
    ) : <p className="mt-6 rounded-xl bg-white p-6 text-center text-slate-600">Photos are on their way. Check back soon.</p>}
  </>);
}
