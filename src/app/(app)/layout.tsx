import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { ImageShrinker } from "@/components/image-shrinker";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { navFor } from "@/lib/nav";
import { AppNav } from "@/components/app-nav";



async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  const { items, tabs } = navFor(session);
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <Suspense><NavProgress /></Suspense>
      <ImageShrinker />
      <AppNav items={items} tabs={tabs} user={session.user.name} role={session.user.role.name} logout={logout} />
      <main className="min-w-0 flex-1 p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-8">{children}</main>
    </div>
  );
}
