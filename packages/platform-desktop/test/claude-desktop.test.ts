import { expect, test } from 'vitest';

import { claudeDesktopPlaces, findClaudeDesktop } from '../main';

const places = claudeDesktopPlaces('/Users/me');

test('finds Claude Desktop in Applications, or in the home Applications', () => {
  expect(
    findClaudeDesktop({
      platform: 'darwin',
      osRelease: '24.1.0',
      places,
      exists: (path) => path === '/Users/me/Applications/Claude.app',
    }),
  ).toEqual({
    supported: true,
    installed: true,
    path: '/Users/me/Applications/Claude.app',
  });
});

test('says when it is not installed', () => {
  expect(
    findClaudeDesktop({
      platform: 'darwin',
      osRelease: '24.1.0',
      places,
      exists: () => false,
    }),
  ).toEqual({ supported: true, installed: false, path: null });
});

test('says when this Mac is too old for it (before macOS 11)', () => {
  expect(
    findClaudeDesktop({
      platform: 'darwin',
      osRelease: '19.6.0',
      places,
      exists: () => true,
    }).supported,
  ).toBe(false);
});
