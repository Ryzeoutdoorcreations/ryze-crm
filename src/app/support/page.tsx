import type { Metadata } from "next";

export const metadata: Metadata = { title: "Support · RyzeOS" };

/** Public support page for the RyzeOS iPhone/iPad app (App Store Connect asks for this link). */
export default function SupportPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-slate-800">
      <h1 className="text-2xl font-bold">RyzeOS support</h1>
      <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
        <p>RyzeOS is the work app for the team at Ryze Outdoor Creations. Accounts are made by the company, so there&apos;s no sign-up in the app.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Can&apos;t sign in or forgot your password?</b> Ask your manager to reset it in Settings &gt; Users.</li>
          <li><b>No notifications?</b> Open Messages in RyzeOS and tap Turn on notifications, or allow them in your iPhone&apos;s Settings &gt; Notifications &gt; RyzeOS.</li>
          <li><b>Not clocked out after an event?</b> Make sure Settings &gt; RyzeOS &gt; Location is set to While Using the App.</li>
        </ul>
        <p>Anything else: call (480) 431-6497 or email <a className="text-violet-700 underline" href="mailto:sales@ryzeoutdoorcreations.com">sales@ryzeoutdoorcreations.com</a>.</p>
        <p><a className="text-violet-700 underline" href="/privacy">Privacy policy</a></p>
      </div>
    </main>
  );
}
