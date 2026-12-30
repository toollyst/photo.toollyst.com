import type { EngineMachine } from '@photo/engine';
import type { Machine, Platform, Settings } from '@photo/platform';
import { describe, expect, it, vi } from 'vitest';

/*
 * The engine learns the machine once, from the platform: its memory, the
 * share of it to keep (a setting, 70 % by default), and the scratch folder
 * with the room the free disk leaves.
 */

const given: EngineMachine[] = [];
vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      ...engine.renderEngine,
      provideMachine: (machine: EngineMachine) => given.push(machine),
    },
  };
});

const {
  MEMORY_SETTING,
  memoryPercent,
  provideMachineToEngine,
  roomForFiles,
  roomToOpen,
} = await import('../../src/entities/photo/lib/machine');
const { registerPlatform } = await import('../../src/shared/platform');

const GIB = 1024 ** 3;

function settingsOf(values: Record<string, string>): Settings {
  return {
    get: (key) => values[key] ?? null,
    set: () => {},
    remove: () => {},
  };
}

describe('the share of memory', () => {
  it('is 70 % unless set', () => {
    registerPlatform({ settings: settingsOf({}) } as unknown as Platform);
    expect(memoryPercent()).toBe(70);
  });

  it('is the one set', () => {
    registerPlatform({
      settings: settingsOf({ [MEMORY_SETTING]: '55' }),
    } as unknown as Platform);
    expect(memoryPercent()).toBe(55);
  });

  it('is 70 % when what is set is not a share', () => {
    for (const kept of ['', 'lots', '0', '120']) {
      registerPlatform({
        settings: settingsOf({ [MEMORY_SETTING]: kept }),
      } as unknown as Platform);
      expect(memoryPercent()).toBe(70);
    }
  });
});

describe('the room for a file', () => {
  const withFree = (free: number | null) =>
    registerPlatform({
      settings: settingsOf({}),
      machine: { freeDisk: async () => free },
    } as unknown as Platform);

  it('leaves the system its margin', async () => {
    withFree(100 * GIB);
    expect(await roomForFiles()).toBe(90 * GIB);
    expect((await roomToOpen())[0]).toBe(90 * GIB);
    withFree(null);
    expect((await roomToOpen())[0]).toBe(Number.POSITIVE_INFINITY);
  });

  it('is there for a small project to open on a disk nearly full', async () => {
    withFree(3 * GIB);
    expect(await roomForFiles()).toBe(0);
    expect(await roomToOpen()).toEqual([0, Math.floor((3 * GIB) / 10)]);
  });
});

describe('the machine the engine is given', () => {
  it('has the memory, the share and the room on the disk', async () => {
    const folder = { kind: 'directory' } as FileSystemDirectoryHandle;
    const machine: Machine = {
      memory: async () => 32 * GIB,
      freeDisk: async () => 100 * GIB,
      scratch: async () => folder,
    };
    registerPlatform({
      settings: settingsOf({}),
      machine,
    } as unknown as Platform);
    await provideMachineToEngine();
    // Once: a second call gives nothing new.
    await provideMachineToEngine();
    expect(given).toEqual([
      { memory: 32 * GIB, percent: 70, scratch: { folder, room: 90 * GIB } },
    ]);
  });
});
