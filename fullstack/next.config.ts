import type { NextConfig } from "next";
import { streamlitOrigin } from "./src/lib/streamlit";
const nextConfig: NextConfig = {
  output: process.env.VERCEL === "1" ? undefined : "standalone",
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: {
    "/*": [
      "node_modules/@img/sharp-*/lib/**/*",
      "node_modules/@img/sharp-libvips-*/lib/**/*",
    ],
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'${process.env.NODE_ENV === "development" ? " ws://localhost:3000 ws://127.0.0.1:3000" : ""}; frame-src ${streamlitOrigin || "'none'"}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
          },
        ],
      },
    ];
  },
};
export default nextConfig;
