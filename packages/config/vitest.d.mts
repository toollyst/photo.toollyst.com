import type { InlineConfig, ViteUserConfig } from 'vitest/config';

/** How a package's unit tests run (`vitest.mjs`); `more`: what only its own need. */
export function unitTests(more?: InlineConfig): ViteUserConfig;
