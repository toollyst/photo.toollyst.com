import type { NextConfig } from 'next';

import pkg from './package.json';

const nextConfig: NextConfig = {
  // The app ships this static build and serves it itself (app://).
  output: 'export',
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@photo/ai-scene',
    '@photo/director',
    '@photo/director-providers',
    '@photo/distribution-desktop',
    '@photo/editor',
    '@photo/editor-assistant',
    '@photo/editor-beginner',
    '@photo/editor-home',
    '@photo/editor-samples',
    '@photo/engine',
    '@photo/engine-director',
    '@photo/engine-tools',
    '@photo/platform',
    '@photo/platform-desktop',
    '@photo/ui',
    '@photo/ui-fields',
  ],
  // The app's version, for Settings › About.
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  poweredByHeader: false,
  images: { unoptimized: true },
};

export default nextConfig;
