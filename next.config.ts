import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Ensure dynamic routes render <meta name="description"> in <head> for Lighthouse/SEO audits
  htmlLimitedBots: /.*/,
};

export default nextConfig;
