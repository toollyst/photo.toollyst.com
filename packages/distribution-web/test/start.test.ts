import { getHost } from '@photo/editor/host';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { startWebDistribution } from '../src/start';

const parts = {
  Link: () => null,
  Image: () => null,
  Script: () => null,
  useNavigate: () => () => {},
};

describe('startWebDistribution', () => {
  afterEach(() => vi.unstubAllEnvs());

  // RT-52: a stray NEXT_PUBLIC_ASSETS_URL in a build must not send the
  // site's pictures to a local server.
  it('uses the assets checkout only in development', () => {
    vi.stubEnv('NEXT_PUBLIC_ASSETS_URL', 'http://127.0.0.1:9');
    vi.stubEnv('NODE_ENV', 'production');
    startWebDistribution(parts);
    expect(getHost().assets).toBeUndefined();

    vi.stubEnv('NODE_ENV', 'development');
    startWebDistribution(parts);
    expect(getHost().assets).toBe('http://127.0.0.1:9');
  });
});
