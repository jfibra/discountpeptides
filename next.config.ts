import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: "/index.html", destination: "/", permanent: true },
      { source: "/about.html", destination: "/about", permanent: true },
      { source: "/suppliers.html", destination: "/suppliers", permanent: true },
      { source: "/privacy.html", destination: "/privacy", permanent: true },
      { source: "/methodology", destination: "/about", permanent: true },
      { source: "/methodology.html", destination: "/about", permanent: true },
      { source: "/calculator", destination: "/", permanent: true },
      { source: "/calculator.html", destination: "/", permanent: true },
      { source: "/testing", destination: "https://peptidehealthdigest.vercel.app/", permanent: true },
      { source: "/testing.html", destination: "https://peptidehealthdigest.vercel.app/", permanent: true },
      { source: "/research", destination: "https://peptidehealthdigest.vercel.app/", permanent: true },
      { source: "/research.html", destination: "https://peptidehealthdigest.vercel.app/", permanent: true },
    ];
  },
};

export default nextConfig;
