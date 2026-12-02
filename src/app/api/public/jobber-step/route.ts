/** Called over and over by netlify/functions/jobber-migrate-background.mts while a Jobber migration is running. */
import { NextResponse } from "next/server";
import { step } from "@/lib/jobber/engine";
import { stepKeyOk } from "@/lib/jobber/access";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!stepKeyOk(req.headers.get("x-ryze-key"))) return NextResponse.json({ error: "Wrong or missing key" }, { status: 401 });
  return NextResponse.json(await step(7000));
}
