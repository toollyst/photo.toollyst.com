import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // No server: build a fully static site so Vercel runs no functions at all.
  output: 'export',
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@photo/distribution-web',
    '@photo/editor',
    '@photo/editor-photos',
    '@photo/editor-layers',
    '@photo/editor-tools',
    '@photo/editor-properties',
    '@photo/editor-samples',
    '@photo/editor-canvas',
    '@photo/editor-quick',
    '@photo/engine',
    '@photo/engine-director',
    '@photo/engine-tools',
    '@photo/platform',
    '@photo/platform-web',
    '@photo/site',
    '@photo/ui',
    '@photo/ui-fields',
  ],
  poweredByHeader: false,
  images: {
    // Vercel Hobby: never route images through Vercel Image Optimization.
    unoptimized: true,
  },
};

export default nextConfig;
