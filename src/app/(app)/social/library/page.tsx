import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canEditSocial, canSeeSocial } from "@/lib/social-rules";
import { libraryFolders, libraryItems } from "@/lib/social-library";
import { SocialLibrary } from "@/components/social/library";

export const metadata = { title: "Social Library" };
export const dynamic = "force-dynamic";

/** Social Library (David, 2026-12-06): videos and photos saved for posts, like a Drive folder. */
export default async function SocialLibraryPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canSeeSocial(s.perms)) redirect("/?denied=marketing");
  const [items, folders] = await Promise.all([libraryItems(), libraryFolders()]);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link href="/social" className="-ml-1 inline-flex items-center gap-1 px-1 py-1 text-sm font-medium text-violet-700"><span className="text-lg leading-none">‹</span> Social</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Library</h1>
        <p className="text-sm text-slate-600">Keep your videos and photos here, sorted into folders. When you make a post, pick them with <b>From Library</b>.</p>
      </div>
      <SocialLibrary items={items} folders={folders} canEdit={canEditSocial(s.perms)} />
    </div>
  );
}
