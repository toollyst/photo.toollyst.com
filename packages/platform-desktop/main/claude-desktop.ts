// Claude Desktop on this Mac, the main process's side of
// AgentHost.findClaudeDesktop and openClaudeDesktop: where it is installed,
// and whether this system is new enough for it.
import { existsSync } from 'node:fs';
import { homedir, release } from 'node:os';
import { join } from 'node:path';

import type { ClaudeDesktopCheck } from '@photo/platform';

/** Claude Desktop's bundle id on macOS. */
export const CLAUDE_BUNDLE_ID = 'com.anthropic.claudefordesktop';

/** Darwin 20 is macOS 11, the oldest system Claude Desktop runs on. */
const OLDEST_DARWIN = 20;

/** Where an app installed by hand or by the App Store lands. */
export const claudeDesktopPlaces = (home = homedir()) => [
  '/Applications/Claude.app',
  join(home, 'Applications', 'Claude.app'),
];

/**
 * Looks for Claude Desktop. `platform`, `osRelease` and `exists` stand in
 * for the system in tests. Returns where it is, if anywhere.
 */
export function findClaudeDesktop({
  platform = process.platform,
  osRelease = release(),
  places = claudeDesktopPlaces(),
  exists = existsSync,
}: {
  platform?: NodeJS.Platform;
  osRelease?: string;
  places?: string[];
  exists?: (path: string) => boolean;
} = {}): ClaudeDesktopCheck & { path: string | null } {
  const darwin = Number.parseInt(osRelease.split('.')[0] ?? '', 10);
  const supported = platform === 'darwin' && darwin >= OLDEST_DARWIN;
  const path = platform === 'darwin' ? (places.find(exists) ?? null) : null;
  return { supported, installed: path !== null, path };
}
