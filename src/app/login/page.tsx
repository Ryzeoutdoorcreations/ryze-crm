import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { createSession, getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { FaceIdSignIn } from "@/components/face-id";

/** After signing in, go back only to the outside-AI consent screen (MCP sign-in); anything else goes home. */
const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/oauth/authorize?") && !n.includes("//") ? n : null);

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) redirect(next ? `/login?error=1&next=${encodeURIComponent(next)}` : "/login?error=1");
  await createSession(user.id);
  await audit(user.id, "user", user.id, "login");
  redirect(next ?? "/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; deleted?: string; out?: string; next?: string }> }) {
  const { error, deleted, out, next: nextParam } = await searchParams;
  const next = safeNext(nextParam);
  if (await getSession()) redirect(next ?? "/");
  return (
    <main className="min-h-screen grid place-items-center bg-slate-100 px-4">
      <form action={login} className="w-full max-w-sm bg-white rounded-xl shadow-sm border border-slate-200 p-8 space-y-4">
        <div className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-20 w-20 rounded-2xl bg-black object-contain" />
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Ryze<span className="text-violet-700">OS</span></h1>
          <p className="text-sm text-slate-500">Sign in to continue</p>
        </div>
        {deleted && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">Your account was deleted and you&apos;ve been signed out.</p>}
        {next && <input type="hidden" name="next" value={next} />}
        {next && <p className="rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-900">Sign in to connect an AI app to RyzeOS.</p>}
        {/* iPhone/iPad app 1.5+ only: Face ID / Touch ID. Pops up by itself unless they just signed out or typed a wrong password. */}
        {!deleted && !next && <FaceIdSignIn auto={!out && !error} />}
        {error && <p className="text-sm text-red-600">That email and password didn&apos;t match.</p>}
        <label className="block text-sm font-medium text-slate-700">Email
          <input name="email" type="email" required autoComplete="email" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-slate-700">Password
          <input name="password" type="password" required autoComplete="current-password" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <button className="w-full rounded-md bg-violet-700 text-white py-2 font-medium hover:bg-violet-800">Sign in</button>
        <p className="pt-2 text-center text-xs text-slate-500">
          RyzeOS is the private work app for the staff of{" "}
          <a href="https://ryzeoutdoorcreations.com" className="text-violet-700 underline">Ryze Outdoor Creations</a>.
          Customers never need to sign in here.
        </p>
        <p className="text-center text-xs text-slate-400"><a href="/privacy" className="underline">Privacy</a> · <a href="/support" className="underline">Support</a></p>
      </form>
    </main>
  );
}
