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
  SOFTWARE_NOTICE_SETTING,
  softwareNoticeDue,
} = await import('../../src/entities/photo/lib/machine');
const { registerPlatform } = await import('../../src/shared/platform');
const { registerHost } = await import('../../src/shared/host');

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

describe('the notice that the machine has no GPU the editor can use', () => {
  /** Settings kept in `values`, as the machine keeps them. */
  function kept(values: Record<string, string>): Settings {
    return {
      get: (key) => values[key] ?? null,
      set: (key, value) => {
        values[key] = value;
      },
      remove: (key) => {
        delete values[key];
      },
    };
  }
  const onVersion = (version: string | undefined) =>
    registerHost({ version } as Parameters<typeof registerHost>[0]);

  it('is said once per machine and app version, not at every launch', () => {
    const values: Record<string, string> = {};
    registerPlatform({ settings: kept(values) } as unknown as Platform);
    onVersion('1.4.0');
    expect(softwareNoticeDue()).toBe(true);
    // The next launch of the same version on this machine: not again.
    expect(softwareNoticeDue()).toBe(false);
    expect(values[SOFTWARE_NOTICE_SETTING]).toBe('1.4.0');
    // A new version says it once more.
    onVersion('1.5.0');
    expect(softwareNoticeDue()).toBe(true);
    expect(softwareNoticeDue()).toBe(false);
    // Another machine (its own settings) is told too.
    registerPlatform({ settings: kept({}) } as unknown as Platform);
    expect(softwareNoticeDue()).toBe(true);
  });

  it('is said where the setting cannot be kept', () => {
    registerPlatform({
      settings: {
        get: () => {
          throw new Error('Storage refused.');
        },
        set: () => {},
        remove: () => {},
      },
    } as unknown as Platform);
    onVersion(undefined);
    expect(softwareNoticeDue()).toBe(true);
    expect(softwareNoticeDue()).toBe(true);
  });
});
