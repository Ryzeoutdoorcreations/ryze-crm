import type { MetadataRoute } from "next";

// RyzeOS is a private staff app: keep every page out of search results, except the public booking page (/book)
// that customers reach from Ryze's website and Google Business Profile.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/book", disallow: "/" }] };
}
