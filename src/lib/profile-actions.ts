"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "./auth";
import { audit } from "./audit";
import { canEditProfile, saveProfile } from "./rep-profile";

/** Saves a customer-facing profile (photo, title, bio). Yourself, or Owner/Admin for anyone. */
export async function saveProfileAction(f: FormData): Promise<{ ok: true } | { error: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const userId = String(f.get("userId") ?? "");
  if (!userId || !canEditProfile(s, userId)) return { error: "You can only edit your own profile." };
  const photo = f.get("photo");
  try {
    await saveProfile(userId, { title: String(f.get("title") ?? ""), bio: String(f.get("bio") ?? ""),
      photo: photo instanceof File ? photo : null, removePhoto: f.get("removePhoto") === "1" });
  } catch (e) { return { error: (e as Error).message }; }
  await audit(s.user.id, "user", userId, "profile", { photo: photo instanceof File && photo.size > 0 ? "changed" : f.get("removePhoto") === "1" ? "removed" : "same" });
  revalidatePath("/account");
  revalidatePath("/settings/users");
  return { ok: true };
}
