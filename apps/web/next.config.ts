import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // No server: build a fully static site so Vercel runs no functions at all.
  output: 'export',
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@photo/ai-scene',
    '@photo/director',
    '@photo/director-providers',
    '@photo/distribution-web',
    '@photo/editor',
    '@photo/editor-assistant',
    '@photo/editor-beginner',
    '@photo/editor-home',
    '@photo/editor-samples',
    '@photo/engine',
    '@photo/engine-director',
    '@photo/engine-tools',
    '@photo/locale-ko',
    '@photo/platform',
    '@photo/platform-web',
    '@photo/site',
    '@photo/ui',
    '@photo/ui-fields',
  ],
  poweredByHeader: false,
  experimental: {
    // Each language has a root layout of its own (app/(en), app/ko), so the
    // 404 page is a whole document (app/global-not-found.tsx).
    globalNotFound: true,
  },
  env: {
    // Always a constant in the bundle, so what only test builds load (the
    // MCP client in the page, with the Director behind it) is dropped from
    // every other build instead of shipping as a chunk nobody asks for.
    NEXT_PUBLIC_E2E: process.env.NEXT_PUBLIC_E2E === 'true' ? 'true' : 'false',
  },
  // `pnpm dev` only: a photo's address (and a shelf of Home) is the studio's page, as vercel.json
  // rewrites it on Vercel (a static export ignores rewrites).
  ...(process.env.NODE_ENV === 'development'
    ? {
        rewrites: async () => [
          { source: '/recent', destination: '/' },
          { source: '/samples', destination: '/' },
          { source: '/samples/:id', destination: '/' },
          { source: '/works/:id', destination: '/' },
          { source: '/ko/recent', destination: '/ko' },
          { source: '/ko/samples', destination: '/ko' },
          { source: '/ko/samples/:id', destination: '/ko' },
          { source: '/ko/works/:id', destination: '/ko' },
        ],
      }
    : {}),
  images: {
    // Vercel Hobby: never route images through Vercel Image Optimization.
    unoptimized: true,
  },
};

export default nextConfig;
