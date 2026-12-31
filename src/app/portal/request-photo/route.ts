/** The signed-in customer adds a photo to their own service request. One photo per request, already shrunk to JPEG by the form. */
import { portalCustomerId } from "@/lib/portal";
import { addRequestPhoto } from "@/lib/warranty-photos";

export async function POST(req: Request) {
  const customerId = await portalCustomerId();
  if (!customerId) return Response.json({ error: "Please sign in again." }, { status: 401 });
  try {
    const f = await req.formData();
    const photo = f.get("photo"), thumb = f.get("thumb");
    if (!(photo instanceof File)) throw new Error("That isn't a photo.");
    const id = await addRequestPhoto(customerId, String(f.get("callId") ?? ""), { bytes: Buffer.from(await photo.arrayBuffer()),
      thumb: thumb instanceof File ? Buffer.from(await thumb.arrayBuffer()) : null, takenAt: Number(f.get("takenAt")) || null });
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
