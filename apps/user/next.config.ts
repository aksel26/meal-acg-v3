import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns"],
  },
  webpack: (config) => {
    config.module.rules.push({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      use: ["@svgr/webpack"],
    });
    return config;
  },
  turbopack: {
    rules: {
      "*.svg": {
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
};

const withPWAConfig = withPWA({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  publicExcludes: ["!noprecache/**/*", "!images/{Calendar,Coffee,lunch,Notice}.png"],
  // 아래 runtimeCaching을 기본 캐시 규칙 앞에 끼운다. 앞에 둔 규칙이 먼저 걸린다
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    // 기본 규칙은 다른 도메인 응답을 1시간 캐시한다. GIPHY 약관은 API 응답과 그림을
    // 저장하거나 캐시하지 못하게 해서 GIPHY 주소는 캐시 없이 네트워크로만 받는다
    runtimeCaching: [
      {
        urlPattern: ({ url }) =>
          url.hostname === "giphy.com" || url.hostname.endsWith(".giphy.com"),
        handler: "NetworkOnly",
      },
    ],
    exclude: [
      /\/_next\/static\/.*(?<!\.p)\.woff2/,
      /\.map$/,
      /^manifest.*\.js$/,
      /(?:^|\/)static\/media\/(Calendar|Coffee|lunch|Notice)\.[^.]+\.png$/,
    ],
  },
});

export default withPWAConfig(nextConfig);
