import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, it } from 'vitest';

import { createAgentSettings } from '../electron/agent-settings';

const folders: string[] = [];
const dataFolder = () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-agent-settings-'));
  folders.push(folder);
  return folder;
};
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('tells each agent where photos were taken unless turned off, kept over a restart (RT-172)', () => {
  const folder = dataFolder();
  const settings = createAgentSettings(folder);
  expect(settings.shareLocation('a')).toBe(true);
  settings.setShareLocation('a', false);
  const again = createAgentSettings(folder);
  expect(again.shareLocation('a')).toBe(false);
  expect(again.shareLocation('b')).toBe(true);
  again.setShareLocation('a', true);
  expect(createAgentSettings(folder).shareLocation('a')).toBe(true);
});

it('forgets an agent’s settings with its pairing', () => {
  const folder = dataFolder();
  const settings = createAgentSettings(folder);
  settings.setShareLocation('a', false);
  settings.setShareLocation('b', false);
  settings.forget('a');
  const again = createAgentSettings(folder);
  expect(again.shareLocation('a')).toBe(true);
  expect(again.shareLocation('b')).toBe(false);
  expect(
    Object.keys(
      JSON.parse(readFileSync(join(folder, 'agent-settings.json'), 'utf8')),
    ),
  ).toEqual(['b']);
});

it('a damaged file turns nothing off', () => {
  const folder = dataFolder();
  writeFileSync(join(folder, 'agent-settings.json'), '[not json');
  expect(createAgentSettings(folder).shareLocation('a')).toBe(true);
});
