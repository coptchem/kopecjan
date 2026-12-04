import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Standalone output is what the Docker image runs. It needs symlink rights on Windows,
  // so it is opt-in via NEXT_OUTPUT=standalone (set in the Dockerfile and in CI).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  reactStrictMode: true,
  poweredByHeader: false,
  // Local embeddings run on onnxruntime-node (native). Keep it out of the bundle and make sure
  // the standalone trace carries the Linux binary and its shared library.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  outputFileTracingIncludes: {
    // onnxruntime-node is loaded by transformers.js with a runtime require the tracer cannot
    // follow; the Dockerfile copies it (with its pnpm links) next to the standalone output.
    "/api/ask": ["./data/index.json"],
  },
  outputFileTracingExcludes: {
    "*": [
      "./node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v6/{win32,darwin}/**",
      "./node_modules/.pnpm/onnxruntime-web@*/**",
      "./.cache/**",
    ],
  },
  images: { formats: ["image/avif", "image/webp"] },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    // Static one-off page kept in public/o2-voicebot/index.html, reachable without the file name.
    return [
      { source: "/o2-voicebot", destination: "/o2-voicebot/index.html" },
      { source: "/o2-guard", destination: "/o2-guard/index.html" },
    ];
  },
};

export default withNextIntl(nextConfig);
