import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // Redirects live in Supabase (admin → Redirects) and are applied by proxy.ts;
  // the original list is the fallback in lib/cms/defaults.ts.
  experimental: {
    globalNotFound: true,
    serverActions: { bodySizeLimit: "6mb" }, // logo / image uploads (5 MB max)
  },
};

export default nextConfig;
