import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.2.95", "127.0.0.1"],
  devIndicators: {
    position: "bottom-right",
  },
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
