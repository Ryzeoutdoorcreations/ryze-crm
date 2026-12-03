import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { drawingSymbols } from "@/lib/site-drawings";
import { SiteDrawingEditor } from "@/components/site-drawing/editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drawing shape" };

/** Drawing a custom shape: the site drawing screen on its grid, without the customer, products, satellite or quote. */
export default async function DrawingShapePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAccess("quotes", "approve");
  const { id } = await params;
  const s = (await drawingSymbols()).find((x) => x.id === id);
  if (!s) notFound();
  return (
    <SiteDrawingEditor mode="symbol" id={s.id} name={s.name} data={{ ...s.data, satellite: false }} canEdit canKits={false}
      customer={{ id: "", name: "Drawing shapes", address: "" }} products={[]} kits={{}} quotes={[]} linked={null} provider="esri" backHref="/settings/drawing-shapes" />
  );
}
