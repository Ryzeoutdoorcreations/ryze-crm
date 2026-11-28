"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireCrewAdmin } from "./access";
import { CREW_KINDS } from "@/lib/crews";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (msg: string) => { revalidatePath("/settings/crews"); revalidatePath("/production/calendar"); redirect(`/settings/crews?ok=${encodeURIComponent(msg)}`); };

export async function updateCrewAction(f: FormData) {
  const session = await requireCrewAdmin();
  const id = str(f, "id"), kind = str(f, "kind");
  const data = { kind: CREW_KINDS[kind] ? kind : "installer", active: str(f, "active") === "1", phone: str(f, "phone") || null, name: str(f, "name") };
  if (!data.name) redirect(`/settings/crews?error=${encodeURIComponent("Name can't be empty.")}`);
  try { await db.crewMember.update({ where: { id }, data }); }
  catch { redirect(`/settings/crews?error=${encodeURIComponent("Another crew member already has that name.")}`); }
  await audit(session.user.id, "crew", id, "update", data);
  done(`${data.name} saved.`);
}

export async function addCrewAction(f: FormData) {
  const session = await requireCrewAdmin();
  const name = str(f, "name"), kind = str(f, "kind");
  if (!name) redirect(`/settings/crews?error=${encodeURIComponent("Enter a name.")}`);
  let id = "";
  try { id = (await db.crewMember.create({ data: { name, kind: CREW_KINDS[kind] ? kind : "installer", phone: str(f, "phone") || null } })).id; }
  catch { redirect(`/settings/crews?error=${encodeURIComponent("There's already someone with that name.")}`); }
  await audit(session.user.id, "crew", id, "create", { name, kind });
  done(`${name} added.`);
}
