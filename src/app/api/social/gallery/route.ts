/** The Gallery's finished jobs and their photos/videos, for picking onto a Social calendar post. */
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { canManageGallery, canSeeGallery, galleryJobs } from "@/lib/gallery";

export async function GET() {
  const s = await getSession();
  if (!s || !canEditSocial(s.perms) || !canSeeGallery(s.perms)) return Response.json({ jobs: [] }, { status: 403 });
  const manage = canManageGallery(s.perms);
  const jobs = await galleryJobs({ manage });
  return Response.json({ jobs: jobs.filter((j) => !j.hidden).slice(0, 60).map((j) => ({
    id: j.id, label: [j.city, j.when].filter(Boolean).join(" · ") || `Job #${j.number}`, title: j.title,
    photos: [...j.after, ...j.before].filter((p) => !p.hidden).map((p) => ({ id: p.id, video: p.video, v: p.v })),
  })) });
}
