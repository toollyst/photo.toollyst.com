import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // No server: build a fully static site so Vercel runs no functions at all.
  output: 'export',
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ['@photo/engine', '@photo/engine-tools'],
  poweredByHeader: false,
  images: {
    // Vercel Hobby: never route images through Vercel Image Optimization.
    unoptimized: true,
  },
};

export default nextConfig;
