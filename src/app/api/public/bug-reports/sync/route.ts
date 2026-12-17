/** Called every 10 minutes by netlify/functions/sync-bug-reports.mts: catches merged fixes and anything the workflow missed. */
import { automationKeyOk } from "@/lib/automations";
import { syncBugReports } from "@/lib/bug-reports";

export async function POST(req: Request) {
  if (!automationKeyOk(req.headers.get("x-ryze-key"))) return Response.json({ error: "Wrong or missing key" }, { status: 401 });
  return Response.json(await syncBugReports());
}
