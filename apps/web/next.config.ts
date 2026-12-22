import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  // The Explorer replaced the old 8-page dashboard; keep old links working.
  async redirects() {
    return [
      { source: "/recorder", destination: "/sessions", permanent: true },
      { source: "/fingerprint", destination: "/behaviour", permanent: true },
      { source: "/root-cause", destination: "/alarms", permanent: true },
      { source: "/billing", destination: "/settings/plan", permanent: true },
    ];
  },
};

export default nextConfig;
