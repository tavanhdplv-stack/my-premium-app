import type { NextConfig } from "next";
import fs from "fs";
import path from "path";

// Generate consistent build ID for client-server update detection
const buildId =
  (globalThis as Record<string, any>).__PREORDER_BUILD_ID__ ||
  ((globalThis as Record<string, any>).__PREORDER_BUILD_ID__ = Date.now().toString());

try {
  const publicDir = path.join(__dirname, 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  fs.writeFileSync(path.join(publicDir, 'version.txt'), buildId);
} catch (e) {}

const nextConfig: NextConfig = {
  output: "export",
  experimental: {
    agentUpgrade: "security",
  },
  env: {
    NEXT_PUBLIC_APP_BUILD_ID: buildId,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'frxgqrhaqjywdlowhdac.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev',
      },
    ],
  },
};

export default nextConfig;
