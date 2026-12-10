/** For the update popup in the iPhone/iPad app (src/components/app-update-prompt.tsx). */
import { getSession } from "@/lib/auth";
import { appVersionInfo } from "@/lib/app-store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSession())) return Response.json({ error: "Please sign in again." }, { status: 401 });
  return Response.json(await appVersionInfo(), { headers: { "Cache-Control": "no-store" } });
}
