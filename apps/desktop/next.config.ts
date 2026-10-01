import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The app ships this static build and serves it itself (app://).
  output: 'export',
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@photo/director',
    '@photo/director-providers',
    '@photo/distribution-desktop',
    '@photo/editor',
    '@photo/editor-assistant',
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
    '@photo/platform-desktop',
    '@photo/ui',
    '@photo/ui-fields',
  ],
  poweredByHeader: false,
  images: { unoptimized: true },
};

export default nextConfig;
