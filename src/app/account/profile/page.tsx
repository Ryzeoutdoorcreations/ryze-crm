import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { pendingPaperwork } from "@/lib/onboarding";
import { RepProfileForm } from "@/components/rep-profile-form";
import { BIO_MAX, DEFAULT_TITLE, TITLE_MAX, needsRepProfile, repPhotoUrl } from "@/lib/rep-profile";

export const metadata = { title: "Your photo and bio · RyzeOS" };

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

/**
 * Sales Reps land here (after their password and paperwork) until they've added a photo and bio, because those go in
 * every customer's "Meet your rep" text and email. Outside the app layout, so it never loops.
 */
export default async function RepProfileSetupPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user } = session;
  if (user.mustChangePassword) redirect("/account/password");
  if (await pendingPaperwork(user.id)) redirect("/onboarding");
  if (!needsRepProfile(user)) redirect("/");
  const first = user.name.split(" ")[0] || "there";
  return (
    <main className="min-h-dvh bg-slate-50 px-4 py-6 sm:py-12">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-10 w-10 rounded-lg bg-black" />
          <p className="font-semibold text-slate-900">RyzeOS</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h1 className="text-xl font-bold text-slate-900">One last step, {first}</h1>
          <p className="text-sm text-slate-600">Before each design appointment, your customer gets a &quot;Meet your rep&quot; text and email with your photo and a short bio,
            so they know who&apos;s coming. Add yours to open RyzeOS. You can change it anytime in My account.</p>
          <RepProfileForm userId={user.id} name={user.name} title={user.jobTitle ?? ""} bio={user.bio ?? ""} photo={repPhotoUrl(user, false)}
            defaultTitle={DEFAULT_TITLE} bioMax={BIO_MAX} titleMax={TITLE_MAX} self required={{ next: "/" }} />
        </div>
        <form action={logout} className="text-center"><button className="text-sm text-slate-500 underline">Sign out</button></form>
      </div>
    </main>
  );
}
