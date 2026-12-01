import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { canEditGalleryStyles, galleryStyles } from "@/lib/gallery";
import { saveGalleryStylesAction } from "@/app/(app)/gallery/actions";

const input = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm";

export default async function GallerySettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditGalleryStyles(s.perms)) redirect("/");
  const sp = await searchParams;
  const styles = await galleryStyles();
  const Row = ({ t }: { t?: (typeof styles)[number] }) => (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="key" value={t?.key ?? ""} />
      <label className="block text-xs text-slate-600">{t ? "Style" : "Add a style"}<input name="label" defaultValue={t?.label} placeholder="e.g. Outdoor Lighting" className={`${input} font-medium`} /></label>
      <label className="block text-xs text-slate-600">Words that match it on a quote or job title (comma separated)<input name="keywords" defaultValue={t?.keywords} placeholder="e.g. light, lighting, landscape lights" className={input} /></label>
      {t && <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" name="remove" value={t.key} className="accent-red-600" />Remove this style</label>}
    </li>
  );
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Gallery</h1>
        <p className="text-sm text-slate-600">The product styles you can sort the <Link href="/gallery" className="font-medium text-violet-700 hover:underline">Gallery</Link> by. RyzeOS reads each finished job&apos;s quote (or the job title for old Jobber jobs) and tags it with every style whose words it finds, so a job can be in more than one. A manager can change a job&apos;s styles by hand on its gallery card.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <form action={saveGalleryStylesAction} className="space-y-4">
        <ol className="space-y-2">
          {styles.map((t) => <Row key={t.key} t={t} />)}
          <Row />
        </ol>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 font-medium text-white">Save styles</button>
      </form>
    </div>
  );
}
