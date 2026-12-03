import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { canManagePaperwork, unseal } from "@/lib/onboarding";

/** Someone's signed onboarding paperwork. It holds their SSN and bank details: only they, Owners and Admins can open it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Sign in first", { status: 401 });
  const { id } = await params;
  const s = await db.onboardingSubmission.findUnique({ where: { id }, select: { userId: true, pdf: true, status: true, user: { select: { name: true } }, packet: { select: { name: true } } } });
  if (!s || !s.pdf) return new Response("Not found", { status: 404 });
  const mine = s.userId === session.user.id;
  if (!mine && !canManagePaperwork(session.user.role.key)) return new Response("Only the owners can open signed paperwork.", { status: 403 });
  let bytes: Buffer;
  try { bytes = unseal(s.pdf); } catch { return new Response("This copy can't be opened (the site's AUTH_SECRET changed since it was signed).", { status: 500 }); }
  if (!mine) await audit(session.user.id, "onboarding", id, "downloaded");
  const name = `${s.packet.name} - ${s.user.name}.pdf`.replace(/[^\w .()-]+/g, "");
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
