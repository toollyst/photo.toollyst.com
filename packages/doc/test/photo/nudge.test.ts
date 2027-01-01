import { describe, expect, it } from 'vitest';

import {
  NUDGE_KEYS,
  type Nudges,
  nudged,
  nudgeSteps,
  type PhotoDocument,
  type Step,
} from '../../src/index';

const JPEG = { raw: false, linear: null };

const step = (
  toolId: string,
  values: Record<string, unknown>,
  more: Partial<Step> = {},
): Step => ({ id: toolId, toolId, values, enabled: true, ...more });

const photo = (...steps: Step[]): PhotoDocument => ({
  steps,
  groups: {},
  selection: { kind: 'source' },
});

const propOf = ({ steps }: PhotoDocument, toolId: string, key: string) =>
  steps.find((each) => each.toolId === toolId)?.values[key];

const times = (count: number, of: PhotoDocument, by: Nudges) =>
  Array.from({ length: count }).reduce<PhotoDocument>(
    (now) => nudged(now, by, JPEG),
    of,
  );

describe('a photo’s values moved from where each is', () => {
  it('keeps photos apart as they were', () => {
    const dark = photo(step('layer:adjust', { exposure: -30 }));
    const light = photo(step('layer:adjust', { exposure: 20 }));
    const by = { exposure: 1 };
    expect(propOf(nudged(dark, by, JPEG), 'layer:adjust', 'exposure')).toBe(20);
    expect(propOf(nudged(light, by, JPEG), 'layer:adjust', 'exposure')).toBe(
      70,
    );
  });

  it('thirds of a stop come to a whole one, and back to none', () => {
    const third = nudgeSteps('exposure').little;
    const up = times(3, photo(), { exposure: third });
    expect(propOf(up, 'layer:adjust', 'exposure')).toBe(50);
    const back = times(3, up, { exposure: -third });
    expect(propOf(back, 'layer:adjust', 'exposure')).toBe(0);
  });

  it('goes no further than a value does, and then changes nothing', () => {
    const at = photo(step('layer:adjust', { contrast: 92 }));
    const most = nudged(at, { contrast: 20 }, JPEG);
    expect(propOf(most, 'layer:adjust', 'contrast')).toBe(100);
    expect(nudged(most, { contrast: 20 }, JPEG)).toBe(most);
  });

  it('leaves a hidden or locked one, and moves the others', () => {
    const held = photo(
      step('layer:adjust', { exposure: 10 }, { locked: true }),
    );
    const next = nudged(held, { exposure: 1, shadows: 5 }, JPEG);
    expect(propOf(next, 'layer:adjust', 'exposure')).toBe(10);
    expect(propOf(next, 'layer:tone', 'shadows')).toBe(5);
  });

  it('adds the layer a value is on where there is none, whichever it is', () => {
    for (const key of NUDGE_KEYS) {
      const next = nudged(photo(), { [key]: 1 }, JPEG);
      const value = next.steps[0]?.values[key];
      expect(value, key).toBe(key === 'exposure' ? 50 : 1);
      expect(next.steps).toHaveLength(1);
    }
  });

  it('a RAW’s exposure goes in stops on its camera’s data', () => {
    const raw = photo(step('layer:raw', { exposure: 0.5, linear: 'asset' }));
    const on = { raw: true, linear: null };
    const next = nudged(raw, { exposure: 1, clarity: 20 }, on);
    expect(propOf(next, 'layer:raw', 'exposure')).toBe(1.5);
    expect(propOf(next, 'layer:presence', 'clarity')).toBe(20);
    expect(propOf(next, 'layer:adjust', 'exposure')).toBeUndefined();
  });

  it('nothing asked is the very photo', () => {
    const one = photo();
    expect(nudged(one, {}, JPEG)).toBe(one);
    expect(nudged(one, { tint: 0 }, JPEG)).toBe(one);
  });
});
