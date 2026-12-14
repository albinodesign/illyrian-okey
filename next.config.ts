import type { NextConfig } from 'next';

/**
 * Security headers are applied by the custom Node server (server/main.ts) so
 * that they also cover API and Socket.IO responses. Next only handles the
 * rendered application shell.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'motion'],
  },
};

export default nextConfig;
