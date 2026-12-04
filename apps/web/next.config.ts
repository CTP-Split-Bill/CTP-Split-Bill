import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    const guestHeaders = [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex" },
    ];
    return [
      { source: "/p/:path*", headers: guestHeaders },
      { source: "/g/:path*", headers: guestHeaders },
    ];
  },
  // Next dev logs literal request URLs by default; bearer links must stay out.
  logging: { incomingRequests: { ignore: [/^\/(?:g|p)\//, /^\/api\/(?:groups|picks)\//] } },
  // PGlite ships WASM; let Node load it directly instead of bundling.
  serverExternalPackages: ["@electric-sql/pglite", "pglite-prisma-adapter"],
};

export default nextConfig;
