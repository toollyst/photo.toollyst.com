import type { FormValues } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  applyDevelopPreset,
  carriedChanges,
  carryChanges,
  copySteps,
  developPresetOf,
  type PhotoDocument,
  PRESET_PARTS,
  type Step,
  SYNC_PARTS,
  syncPartsOf,
  syncSettings,
} from '../../src';
import { EMPTY, tools } from '../fixtures';

/*
 * A camera RAW's own data belongs to its photo: another photo given it
 * would show the first one's picture, and a RAW whose data went would lose
 * its development. What is set on it goes all the same: exposure in stops
 * and white balance as far as it was moved, on Adjust where there is no
 * camera data.
 */

let count = 0;
const step = (toolId: string, values: FormValues): Step => ({
  id: `s${++count}`,
  toolId,
  values,
  enabled: true,
});
const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });

const raw = () =>
  of(
    step('layer:raw', { linear: 'camera-a', exposure: -1, temperature: 20 }),
    step('layer:crop', { rect: { x: 0, y: 0, width: 0.5, height: 1 } }),
    step('layer:adjust', { contrast: 12 }),
  );
const jpeg = () => of(step('layer:adjust', { contrast: 5, exposure: 9 }));

/** What a photo has of the other's camera data. */
const camera = (steps: readonly Step[] = []) =>
  steps.flatMap(({ toolId, values }) =>
    toolId === 'layer:raw' ? [values.linear] : [],
  );

describe('a RAW’s camera data stays with its photo', () => {
  test('not one of the parts to sync', () => {
    expect(syncPartsOf(raw())).toEqual(['white-balance', 'tone', 'crop']);
  });

  test('syncing every part, either way', () => {
    const onto = syncSettings(jpeg(), raw(), SYNC_PARTS, 'A');
    expect(camera(onto?.steps)).toEqual([]);
    expect(tools({ ...EMPTY, steps: onto?.steps ?? [] })).toContain(
      'layer:crop',
    );
    const back = syncSettings(raw(), jpeg(), SYNC_PARTS, 'B');
    expect(back?.steps[0]).toMatchObject({
      toolId: 'layer:raw',
      values: { linear: 'camera-a', exposure: 0.45, temperature: 0 },
    });
  });

  test('every step copied to another photo, either way; a copy of the photo keeps it', () => {
    expect(camera(copySteps(raw(), 'A', jpeg()).steps)).toEqual([]);
    const back = copySteps(jpeg(), 'B', raw()).steps;
    expect(camera(back)).toEqual(['camera-a']);
    expect(tools({ ...EMPTY, steps: back })).toEqual([
      'layer:raw',
      'layer:adjust',
    ]);
    expect(camera(copySteps(raw(), 'A').steps)).toEqual(['camera-a']);
  });

  test('Auto Sync', () => {
    const before = raw();
    const after = {
      ...before,
      steps: before.steps.map((each, i) =>
        i ? each : { ...each, values: { ...each.values, exposure: -2 } },
      ),
    };
    expect(carriedChanges(before, after)).toEqual([
      { toolId: 'layer:adjust', nth: 0, values: { exposure: -40 } },
    ]);
    const added = carriedChanges(of(...before.steps.slice(1)), before);
    expect(camera(carryChanges(jpeg(), added, 'A')?.steps)).toEqual([]);
  });

  test('develop presets', () => {
    const preset = developPresetOf(raw(), { name: 'Mine' });
    if (!preset) throw new Error('no preset');
    expect(camera(preset.steps)).toEqual([]);
    expect(camera(applyDevelopPreset(jpeg(), preset)?.steps)).toEqual([]);
    const plain = developPresetOf(jpeg(), {
      name: 'Plain',
      parts: PRESET_PARTS,
    });
    if (!plain) throw new Error('no preset');
    expect(camera(applyDevelopPreset(raw(), plain)?.steps)).toEqual([
      'camera-a',
    ]);
  });
});
