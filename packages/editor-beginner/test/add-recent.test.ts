import { registerPlatform } from '@photo/editor/platform';
import { beforeEach, describe, expect, test } from 'vitest';

import { recentIds } from '../src/features/add-items';
import { noteRecent } from '../src/features/add-items/model/recent';

const KEY = 'toollyst:add-recent';

/** This device's settings, by hand; `blocked` as a private window's are. */
function device({ blocked = false } = {}) {
  const kept = new Map<string, string>();
  const guard = () => {
    if (blocked) throw new Error('blocked');
  };
  registerPlatform({
    settings: {
      get: (key: string) => {
        guard();
        return kept.get(key) ?? null;
      },
      set: (key: string, value: string) => {
        guard();
        kept.set(key, value);
      },
    },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  return kept;
}

describe('what was added last', () => {
  beforeEach(() => {
    device();
  });

  test('the newest first, each once, eight at most', () => {
    expect(recentIds()).toEqual([]);
    for (let i = 0; i < 10; i++) noteRecent(`item:${i}`);
    expect(recentIds()).toEqual(
      [9, 8, 7, 6, 5, 4, 3, 2].map((i) => `item:${i}`),
    );
    noteRecent('item:5');
    expect(recentIds().slice(0, 3)).toEqual(['item:5', 'item:9', 'item:8']);
    expect(recentIds()).toHaveLength(8);
  });

  test('something else kept there is nothing', () => {
    const kept = device();
    for (const other of ['{', '{"a":1}', 'null', '3']) {
      kept.set(KEY, other);
      expect(recentIds()).toEqual([]);
    }
    kept.set(KEY, '["effect:blur", 3, null, "effect:blur"]');
    expect(recentIds()).toEqual(['effect:blur']);
  });

  test('a blocked storage keeps nothing and stops nothing', () => {
    device({ blocked: true });
    expect(() => noteRecent('effect:blur')).not.toThrow();
    expect(recentIds()).toEqual([]);
  });
});
