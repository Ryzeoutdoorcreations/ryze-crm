import type { MetadataRoute } from "next";

// RyzeOS is a private staff app: keep every page out of search results.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
