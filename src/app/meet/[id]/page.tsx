import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEFAULT_TITLE, publicProfile, repPhotoUrl } from "@/lib/rep-profile";
import { getSetting } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const u = await publicProfile((await params).id);
  const img = u ? repPhotoUrl(u) : null;
  return u ? { title: `Meet ${u.name} · Ryze Outdoor Creations`, robots: { index: false },
    openGraph: { title: `Meet ${u.name}`, description: u.jobTitle || DEFAULT_TITLE, ...(img ? { images: [img] } : {}) } } : { title: "Ryze Outdoor Creations" };
}

/** Public "Meet your rep" page, linked from the intro text and email. Always light. */
export default async function MeetPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await publicProfile((await params).id);
  if (!u) notFound();
  const phone = await getSetting("company.phone");
  const photo = repPhotoUrl(u, false);
  const first = u.name.split(" ")[0];
  return (
    <main className="min-h-dvh bg-slate-100 px-4 py-6 sm:py-12">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl bg-white shadow-sm">
        <div className="flex items-center gap-3 bg-[#0b0b10] px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-10 w-10 rounded-lg" />
          <p className="font-semibold text-white">Ryze Outdoor Creations</p>
        </div>
        <div className="px-6 pb-8 pt-8 text-center">
          {photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={photo} alt={u.name} className="mx-auto h-40 w-40 rounded-full object-cover ring-4 ring-violet-100" />
            : <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-violet-700 text-4xl font-bold text-white">
                {u.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</div>}
          <h1 className="mt-4 text-2xl font-bold text-slate-900">{u.name}</h1>
          <p className="font-semibold text-violet-700">{u.jobTitle || DEFAULT_TITLE}</p>
          {u.bio && <div className="mt-5 space-y-3 text-left text-[15px] leading-relaxed text-slate-700">
            {u.bio.split(/\n+/).filter((t) => t.trim()).map((t, i) => <p key={i}>{t}</p>)}</div>}
          {phone && (
            <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="mt-7 block rounded-xl bg-violet-700 px-4 py-3 font-semibold text-white">
              Questions before your appointment? Call {phone}</a>
          )}
          <p className="mt-4 text-sm text-slate-500">{first} and the Ryze team will see you soon!</p>
        </div>
      </div>
    </main>
  );
}
