import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { canEditGalleryStyles, canManageGallery, canSeeGallery, galleryJobs, galleryStyles } from "@/lib/gallery";
import { GalleryView } from "@/components/gallery/gallery-view";

export const metadata = { title: "Gallery" };

/** Past work by product style, for showing homeowners on the iPad. City only, never names or addresses. */
export default async function GalleryPage({ searchParams }: { searchParams: Promise<{ style?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeGallery(s.perms)) redirect("/");
  const manage = canManageGallery(s.perms);
  const [{ style = "" }, styles, jobs] = await Promise.all([searchParams, galleryStyles(), galleryJobs({ manage })]);
  return <GalleryView jobs={jobs} styles={styles.map(({ key, label }) => ({ key, label }))} initialStyle={style}
    manage={manage} editStyles={canEditGalleryStyles(s.perms)} openJobs={can(s.perms, "production")} />;
}
