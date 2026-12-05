import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · RyzeOS" };

/** Public privacy policy for RyzeOS and its iPhone/iPad app (App Store Connect asks for this link). */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-800">
      <h1 className="text-2xl font-bold">RyzeOS privacy policy</h1>
      <p className="mt-1 text-sm text-slate-500">Last updated November 30, 2026</p>
      <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
        <p>RyzeOS is the private work app of Ryze Outdoor Creations (190 E Corporate Pl, Suite 4, Chandler, AZ 85225). Only Ryze staff and contractors with an account made by the company can sign in. This policy covers the RyzeOS website at ryzeos.net and the RyzeOS app for iPhone and iPad.</p>
        <h2 className="pt-2 text-lg font-semibold">What RyzeOS keeps</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Your account:</b> your name, work email, phone number and role.</li>
          <li><b>Your work:</b> the customers, appointments, quotes, jobs, photos, messages and notes you add.</li>
          <li><b>Location, only at events:</b> when you clock in at a Ryze event, and while you stay on the clock, the app checks your location so it can confirm you&apos;re at the event and clock you out when you leave. Location is not tracked when you&apos;re off the clock.</li>
          <li><b>Notifications:</b> a device address from Apple so the app can send you work notifications, such as new messages.</li>
          <li><b>Sign-in records:</b> when you sign in and what changes you make, for security and job history.</li>
        </ul>
        <h2 className="pt-2 text-lg font-semibold">How it&apos;s used</h2>
        <p>Only to run Ryze&apos;s business: scheduling, sales, projects, payroll for event hours, and team messaging. RyzeOS has no ads, does not track you across other apps or websites, and does not sell any information.</p>
        <h2 className="pt-2 text-lg font-semibold">Who else handles it</h2>
        <p>Services that run RyzeOS for Ryze, under their own privacy terms: hosting (Netlify), database (Supabase), email (Resend), notifications (Apple), maps and voice (Google), and the Onyx assistant (Anthropic). Customer financing goes through GoodLeap and accounting through QuickBooks.</p>
        <h2 className="pt-2 text-lg font-semibold">Your choices</h2>
        <p>You can turn off location and notifications for RyzeOS at any time in your device&apos;s Settings. You can delete your account yourself in the app under My account, then Delete my account. To see or correct your account information, ask a Ryze manager or contact us below. Records Ryze must keep for business or legal reasons, such as signed contracts and pay records, are kept as long as required.</p>
        <h2 className="pt-2 text-lg font-semibold">Contact</h2>
        <p>Ryze Outdoor Creations · (480) 431-6497 · <a className="text-violet-700 underline" href="mailto:sales@ryzeoutdoorcreations.com">sales@ryzeoutdoorcreations.com</a></p>
      </div>
    </main>
  );
}
