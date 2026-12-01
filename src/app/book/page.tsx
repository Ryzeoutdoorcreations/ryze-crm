import type { Metadata } from "next";
import { bookingConfig, formTicket, openSlots, sourceName } from "@/lib/booking";
import { placesReady } from "@/lib/places";
import { getSetting } from "@/lib/settings";
import { phone as fmtPhone } from "@/lib/format";
import { BookingForm } from "./book-form";

/**
 * Public online booking page: https://ryzeos.net/book (David, 2026-12-01).
 *   ?src=website (default) or ?src=google tags where the lead came from.
 *   ?embed=1 drops the page header for the iframe on Ryze's website.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Book a free design consultation · Ryze Outdoor Creations" },
  description: "Pick a time for a free in-home design consultation with Ryze Outdoor Creations: turf, pavers, pergolas, outdoor kitchens and more.",
  robots: { index: true, follow: false },
  openGraph: { title: "Book a free design consultation", description: "Ryze Outdoor Creations · Chandler, AZ", images: ["/ryze-logo.png"] },
};

export default async function BookPage({ searchParams }: { searchParams: Promise<{ src?: string; embed?: string }> }) {
  const sp = await searchParams;
  const embed = sp.embed === "1";
  const cfg = await bookingConfig();
  const [days, address, phone, roc] = await Promise.all([openSlots(cfg), getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  const tel = String(phone).replace(/\D/g, "");
  const src = (sp.src ?? "website").toLowerCase().replace(/[^a-z]/g, "").slice(0, 20);

  return (
    <div className={`min-h-dvh ${embed ? "bg-white" : "bg-slate-50"}`}>
      {!embed && (
        <header className="bg-black text-white">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="h-12 w-12 rounded-xl object-contain" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">Ryze Outdoor Creations</p>
              <p className="hidden text-xs text-slate-300 sm:block">Turf · Pavers · Pergolas · Outdoor living</p>
            </div>
            <a href={`tel:${tel}`} className="shrink-0 rounded-full border border-white/30 px-3 py-1.5 text-sm font-medium"><span className="sm:hidden">📞 Call</span><span className="hidden sm:inline">Call {fmtPhone(String(phone))}</span></a>
          </div>
        </header>
      )}
      <main className={`mx-auto max-w-2xl px-4 ${embed ? "py-4" : "py-6"}`}>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Book your free design consultation</h1>
        <p className="mt-1 text-slate-600">A Ryze designer comes to your home, walks your yard with you and puts together a design and price. It takes about {Math.round(cfg.minutes / 30) / 2} hours and there&apos;s no cost or obligation.</p>
        <BookingForm days={days} enabled={cfg.enabled} services={cfg.services} lookup={placesReady()} ticket={formTicket()} src={src} sourceLabel={sourceName(src)}
          phone={fmtPhone(String(phone))} tel={tel} embed={embed} />
      </main>
      <footer className={`mx-auto max-w-2xl px-4 pb-8 text-center text-xs text-slate-500 ${embed ? "pt-2" : "pt-4"}`}>
        Ryze Outdoor Creations · {address} · <a href={`tel:${tel}`} className="underline">{fmtPhone(String(phone))}</a> · ROC #{roc}
        <br /><a href="/privacy" className="underline">Privacy</a>
      </footer>
    </div>
  );
}
