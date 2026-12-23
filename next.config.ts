import path from "node:path";
import type { NextConfig } from "next";

const vps = process.env.TICKET_DESK_VPS_BUILD === "1";
const nextConfig: NextConfig = vps ? {
  output: "standalone",
  webpack(config, { webpack, isServer }) {
    if (isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(
        /^cloudflare:workers$/,
        path.resolve("deploy/vps/worker-env.ts"),
      ));
    }
    return config;
  },
} : {};

export default nextConfig;
