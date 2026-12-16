import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
  transpilePackages: ["@atithiflow/shared", "@atithiflow/tokens", "@atithiflow/i18n"],
};

export default nextConfig;
