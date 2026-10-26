import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // No server: build a fully static site so Vercel runs no functions at all.
  output: 'export',
  // The site as it ships, built beside a test build (`build:site`, for the
  // site's end-to-end tests): its own folder, so the two never mix.
  ...(process.env.SITE_OUT ? { distDir: process.env.SITE_OUT } : {}),
  reactCompiler: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@photo/ui-scene',
    '@photo/director-mcp',
    '@photo/director-tools',
    '@photo/distribution-web',
    '@photo/editor',
    '@photo/editor-ai',
    '@photo/editor-beginner',
    '@photo/editor-home',
    '@photo/engine',
    '@photo/doc',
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
  // Test builds: the studio around every page, imported (not lazy, which
  // would show Home only after the first paint), and the Korean of all it
  // says, where the site's /ko pages register the site's texts only. Other
  // builds never see either.
  ...(process.env.NEXT_PUBLIC_E2E === 'true'
    ? {
        turbopack: {
          resolveAlias: {
            '@photo/distribution-web/workspace':
              '@photo/distribution-web/studio-workspace',
            '@photo/distribution-web/ko': '@photo/distribution-web/studio-ko',
          },
        },
      }
    : {}),
  // `pnpm dev` of a test build only: a photo's address is the studio's page
  // (the E2E server does the same; the shipped web has no studio).
  ...(process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_E2E === 'true'
    ? {
        rewrites: async () => [
          { source: '/works/:id', destination: '/' },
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
