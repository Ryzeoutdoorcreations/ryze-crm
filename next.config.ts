import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Jobber export upload is about 2 MB (Netlify allows up to 6 MB per request).
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
};

export default nextConfig;
