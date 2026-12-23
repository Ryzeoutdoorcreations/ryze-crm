/** Onyx orb design preview (David 2026-12-23). Test copies only, Owner only; on the live site this page does not exist. */
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { isPreviewHost } from "@/lib/preview-host";
import { OnyxOrbLab } from "@/components/onyx-orb/lab";

export const metadata = { title: "Onyx orb preview" };
export const dynamic = "force-dynamic";

export default async function OnyxLabPage() {
  const h = await headers();
  if (!isPreviewHost(h.get("x-forwarded-host") ?? h.get("host"))) notFound();
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.role.key !== "owner") notFound();
  return <OnyxOrbLab />;
}
