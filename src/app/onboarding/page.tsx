import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManagePaperwork, companyInfo, loadPacket } from "@/lib/onboarding";
import { autoValues, type Answers } from "@/lib/onboarding-layout";
import { OnboardingFlow } from "@/components/onboarding/flow";

export const metadata = { title: "Onboarding paperwork · RyzeOS" };

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

/**
 * New teammates land here until their onboarding paperwork is filled out and e-signed (the app layout sends them).
 * Owners and Admins can open ?preview=<packetId> to see a packet the way a new hire will; nothing is saved.
 */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  const { preview } = await searchParams;
  const previewing = !!preview && canManagePaperwork(session.user.role.key);
  const sub = previewing ? null : await db.onboardingSubmission.findFirst({ where: { userId: session.user.id, status: "pending" }, orderBy: { createdAt: "asc" } });
  if (!previewing && !sub) redirect("/");
  const packet = await loadPacket(previewing ? preview! : sub!.packetId);
  if (!packet) redirect(previewing ? "/settings/onboarding?error=That%20packet%20is%20gone." : "/");

  const auto = autoValues(session.user, await companyInfo(), new Date());
  // Fill in what RyzeOS already knows (name, email, phone) so they only check it.
  const answers: Answers = { ...((sub?.answers as Answers | null) ?? {}) };
  for (const f of packet.layout.fields) if (f.fill === "hire" && f.auto && !answers[f.id] && auto[f.auto]) answers[f.id] = auto[f.auto];

  return (
    <OnboardingFlow
      packet={{ id: packet.id, name: packet.name, layout: { sections: packet.layout.sections, fields: packet.layout.fields.filter((f) => f.fill === "hire") }, pageCount: packet.pageCount, pageSizes: packet.pageSizes, v: packet.updatedAt.getTime() }}
      firstName={session.user.name.split(" ")[0] || "there"}
      initial={{ answers, signature: sub?.signature ?? null, signedFields: (sub?.signedFields as Record<string, string> | null) ?? {}, step: sub?.step ?? 0, consent: !!sub?.consentAt }}
      preview={previewing}
      logout={logout}
    />
  );
}
