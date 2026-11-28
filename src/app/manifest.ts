import type { MetadataRoute } from "next";

/** Lets phones and iPads add RyzeOS to the home screen and open it full screen, like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RyzeOS", short_name: "RyzeOS", description: "Ryze Outdoor Creations: leads, sales, production and money in one place.",
    start_url: "/", scope: "/", display: "standalone", orientation: "any", background_color: "#0b0b14", theme_color: "#0f172a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
