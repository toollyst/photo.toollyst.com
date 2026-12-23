import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { startReplacing, type WholeWrite } from '../main';
import { createDesktopPlatform, type DesktopBridge } from '../src';

// A file the window saves crosses to the app a part at a time, never in one
// buffer (a window's holds at most about 2 GB; a PSB is larger, RT-188):
// through a stand-in for the preload bridge over the main process's writes.
function bridgeOver(file: string, { failAt = -1 } = {}) {
  const writes = new Map<number, WholeWrite>();
  const parts: number[] = [];
  const bridge = {
    agents: {
      async saveFile() {
        writes.set(1, await startReplacing(file));
        return { id: 1, path: file };
      },
    },
    parts: {
      async write(id: number, part: Uint8Array) {
        if (parts.length === failAt) throw new Error('The disk is full.');
        parts.push(part.length);
        await writes.get(id)?.write(part);
      },
      finish: async (id: number) => writes.get(id)?.finish(),
      abort: async (id: number) => writes.get(id)?.abort(),
    },
  } as unknown as DesktopBridge;
  const { agents } = createDesktopPlatform(() => bridge);
  if (!agents) throw new Error('The desktop has agents.');
  return { agents, parts };
}

it('saves a file larger than one part in parts, whole', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-parts-'));
  const file = join(folder, 'Large.psb');
  const { agents, parts } = bridgeOver(file);
  const size = 2 * 64 * 1024 * 1024 + 5;
  const data = new Uint8Array(size);
  data[0] = 1;
  data[size - 1] = 2;
  expect(await agents.saveFile('agent', file, new Blob([data]))).toBe(file);
  expect(parts).toEqual([64 * 1024 * 1024, 64 * 1024 * 1024, 5]);
  const written = readFileSync(file);
  expect(written.length).toBe(size);
  expect([written[0], written[size - 1]]).toEqual([1, 2]);
});

it('leaves the person’s file when a part fails', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-parts-'));
  const file = join(folder, 'Large.psb');
  writeFileSync(file, 'the original');
  const { agents } = bridgeOver(file, { failAt: 1 });
  const data = new Blob([new Uint8Array(64 * 1024 * 1024 + 1)]);
  await expect(agents.saveFile('agent', file, data)).rejects.toThrow(/full/);
  expect(readFileSync(file, 'utf8')).toBe('the original');
  expect(readdirSync(folder)).toEqual(['Large.psb']);
});
