import type { FormValues } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  applyDevelopPreset,
  carriedChanges,
  carryChanges,
  copyAll,
  developPresetOf,
  type PhotoDocument,
  type Step,
  type SyncPart,
  syncSettings,
} from '../../src';
import { EMPTY } from '../fixtures';

/*
 * Exposure and white balance between a RAW, which has them on its camera's
 * data, and any other photo, which has them on Adjust.
 */

let count = 0;
const step = (toolId: string, values: FormValues): Step => ({
  id: `s${++count}`,
  toolId,
  values,
  enabled: true,
});
const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });
const raw = (linear: string, values: FormValues, ...more: Step[]) =>
  of(step('layer:raw', { linear, ...values }), ...more);

const values = (photo: { steps: Step[] } | null, toolId: string) =>
  photo?.steps.find((each) => each.toolId === toolId)?.values;

const LIGHT: SyncPart[] = ['tone', 'white-balance'];

describe('a RAW’s light goes to other photos', () => {
  const lead = raw('a', { exposure: -1.25, temperature: 20, tint: -8 });

  test('to another RAW as it is', () => {
    const made = syncSettings(raw('b', { exposure: 2 }), lead, LIGHT, 'A');
    expect(values(made, 'layer:raw')).toMatchObject({
      linear: 'b',
      exposure: -1.25,
      temperature: 20,
      tint: -8,
    });
    // Nothing is left on an Adjust it had none of.
    expect(values(made, 'layer:adjust')).toBeUndefined();
  });

  test('to a JPEG by as many stops, and back', () => {
    const jpeg = of(step('layer:adjust', { contrast: 5, exposure: 9 }));
    const made = syncSettings(jpeg, lead, LIGHT, 'A');
    expect(values(made, 'layer:adjust')).toMatchObject({
      exposure: -25,
      temperature: 20,
      tint: -8,
      contrast: 0,
    });
    const from = of(step('layer:adjust', { exposure: 10, temperature: -5 }));
    const back = syncSettings(lead, from, LIGHT, 'B');
    expect(values(back, 'layer:raw')).toMatchObject({
      linear: 'a',
      exposure: 0.5,
      temperature: -5,
      tint: 0,
    });
    expect(values(back, 'layer:adjust')).toBeUndefined();
  });

  test('only of the parts chosen', () => {
    const other = raw('b', { exposure: 2, tint: 3 });
    const made = syncSettings(other, lead, ['white-balance'], 'A');
    expect(values(made, 'layer:raw')).toMatchObject({
      exposure: 2,
      temperature: 20,
      tint: -8,
    });
    expect(syncSettings(other, lead, ['crop'], 'A')).toBeNull();
    expect(syncSettings(lead, lead, LIGHT, 'A')).toBeNull();
  });

  test('to a RAW nothing was set on yet, given its camera data', () => {
    const made = syncSettings(EMPTY, lead, LIGHT, 'A', {
      on: { raw: true, linear: 'new' },
    });
    expect(made?.steps).toMatchObject([
      { toolId: 'layer:raw', values: { linear: 'new', exposure: -1.25 } },
    ]);
  });

  test('with every step, and in a preset by half', () => {
    const all = copyAll(raw('b', {}), raw('a', { exposure: 1 }), 'A');
    expect(all.steps).toMatchObject([
      { toolId: 'layer:raw', values: { linear: 'b', exposure: 1 } },
    ]);
    const preset = developPresetOf(lead, { name: 'Mine' });
    if (!preset) throw new Error('no preset');
    const half = applyDevelopPreset(raw('b', { exposure: 0.75 }), preset, 50);
    expect(values(half, 'layer:raw')).toMatchObject({
      exposure: -0.25,
      temperature: 10,
    });
  });

  test('as it is moved, with Auto Sync', () => {
    const moved = (photo: PhotoDocument, to: FormValues): PhotoDocument => ({
      ...photo,
      steps: photo.steps.map((each) =>
        each.toolId === 'layer:raw'
          ? { ...each, values: { ...each.values, ...to } }
          : each,
      ),
    });
    const changes = carriedChanges(lead, moved(lead, { exposure: -1.5 }));
    const onto = carryChanges(raw('b', { exposure: 2, tint: 4 }), changes, 'A');
    expect(values(onto, 'layer:raw')).toMatchObject({
      linear: 'b',
      exposure: -1.5,
      tint: 4,
    });
    const jpeg = of(step('layer:adjust', { exposure: 9, contrast: 5 }));
    expect(
      values(carryChanges(jpeg, changes, 'A'), 'layer:adjust'),
    ).toMatchObject({ exposure: -30, contrast: 5 });
    // Its first value adds its camera data: only that value goes.
    const first = carriedChanges(EMPTY, raw('a', { tint: 6 }));
    expect(
      values(carryChanges(jpeg, first, 'A'), 'layer:adjust'),
    ).toMatchObject({ exposure: 9, tint: 6 });
  });
});
