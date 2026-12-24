import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user and authenticated, so there is nothing to prerender or share.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  poweredByHeader: false,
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
