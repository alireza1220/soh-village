import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A prerendered shell would send 200 before a removed entry can return 404.
  // Wait for the document head even for clients that don't run JavaScript.
  htmlLimitedBots: /.*/,
  async redirects() {
    return [{ source: "/", destination: "/fa", permanent: false }];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
