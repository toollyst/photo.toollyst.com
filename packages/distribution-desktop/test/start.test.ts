import { getHost } from '@photo/editor/host';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { startDesktopDistribution } from '../src/start';

const parts = { Link: () => null, Image: () => null };

describe('startDesktopDistribution', () => {
  afterEach(() => vi.unstubAllEnvs());

  // RT-52: a stray NEXT_PUBLIC_ASSETS_URL in a packaged build must not point
  // the app's pictures at a local server.
  it('uses the assets checkout only in development', () => {
    vi.stubEnv('NEXT_PUBLIC_ASSETS_URL', 'http://127.0.0.1:9');
    vi.stubEnv('NODE_ENV', 'production');
    startDesktopDistribution(parts);
    expect(getHost().assets).toBeUndefined();

    vi.stubEnv('NODE_ENV', 'development');
    startDesktopDistribution(parts);
    expect(getHost().assets).toBe('http://127.0.0.1:9');
  });
});
