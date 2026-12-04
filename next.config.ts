import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  // No remote image hosts are trusted; local image optimization remains enabled.
  images: { remotePatterns: [] },
  generateBuildId: async () => process.env.KOONPINAI_BUILD_ID ?? null,
  devIndicators: false,
  // Clean CI/container builds do not reuse .next/cache. Avoid retaining and
  // serializing a Turbopack cache alongside the TypeScript build worker.
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
    turbopackFileSystemCacheForBuild: false,
    webpackMemoryOptimizations: true,
  },
  // Callback query strings and Server Action arguments contain private data.
  logging: false,
  async headers() {
    return [
      {
        source: "/api/auth/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
  // Keep fictional browser regressions separate from the real app's output.
  distDir: process.env.KOONPINAI_E2E === "true" ? ".next-e2e" : ".next",
};
export default nextConfig;
