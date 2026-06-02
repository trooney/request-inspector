import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  allowedDevOrigins: isDev ? ["192.168.2.95", "192.168.2.86", "127.0.0.1"] : [],
  devIndicators: {
    position: "bottom-right",
  },
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
