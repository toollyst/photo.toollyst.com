import type { AreaShape, FormValues } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  carriedChanges,
  carryChanges,
  leftBehind,
  type PhotoDocument,
  type Step,
  syncPartsOf,
  syncSettings,
} from '../../src';
import { EMPTY } from '../fixtures';

/*
 * Local adjustments between photos: each is matched with one of the same
 * thing (a sky with a sky), and one on this photo's own selection stays with
 * it, neither sent nor taken for another's.
 */

let count = 0;
const step = (toolId: string, values: FormValues = {}): Step => ({
  id: `s${++count}`,
  toolId,
  values,
  enabled: true,
});
const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });

const SKY: AreaShape = { kind: 'sky' };
const SUBJECT: AreaShape = { kind: 'subject' };
const OWN: AreaShape = { kind: 'pixels', asset: 'picked' };
/** Pixels found by asking for the sky. */
const FOUND: AreaShape = { kind: 'pixels', asset: 'found', found: SKY };

const local = (exposure: number, ...shapes: AreaShape[]) =>
  step('layer:adjust', {
    exposure,
    mask: 'area',
    maskSelection: {
      parts: shapes.map((shape) => ({ op: 'add' as const, shape })),
      feather: 0,
      invert: false,
    },
  });

const exposures = (photo: { steps: Step[] } | null | undefined) =>
  photo?.steps.map(({ values }) => values.exposure);

const set = (photo: PhotoDocument, id: string, to: FormValues) => ({
  ...photo,
  steps: photo.steps.map((each) =>
    each.id === id ? { ...each, values: { ...each.values, ...to } } : each,
  ),
});

describe('local adjustments go to what is the same', () => {
  test('a value moved goes to the sky, not to whichever is second', () => {
    const [own, sky] = [local(5, OWN), local(-10, SKY)];
    const lead = of(own, sky);
    const other = of(local(1, OWN), local(2, SUBJECT), local(3, SKY));
    const changes = carriedChanges(lead, set(lead, sky.id, { exposure: -30 }));
    expect(exposures(carryChanges(other, changes, 'A'))).toEqual([1, 2, -30]);
    // One moved on the photo's own selection goes nowhere.
    expect(carriedChanges(lead, set(lead, own.id, { exposure: 9 }))).toEqual(
      [],
    );
  });

  test('given this photo’s selection too, it stops going, and none of the others’ goes away', () => {
    const sky = local(-10, SKY);
    const lead = of(sky);
    const mixed = set(lead, sky.id, {
      maskSelection: local(0, SKY, OWN).values.maskSelection,
    });
    expect(carriedChanges(lead, mixed)).toEqual([]);
    const moved = set(mixed, sky.id, { exposure: -50 });
    expect(carriedChanges(mixed, moved)).toEqual([]);
    expect(carriedChanges(mixed, lead)).not.toContainEqual(
      expect.objectContaining({ added: true }),
    );
  });

  test('a photo with none like it gets none from a value moved', () => {
    const sky = local(-10, SKY);
    const lead = of(sky);
    const changes = carriedChanges(lead, set(lead, sky.id, { exposure: -30 }));
    expect(carryChanges(of(local(2, SUBJECT)), changes, 'A')).toBeNull();
  });

  test('put on again, it takes the place of the one put on before, found or not', () => {
    const lead = of(local(-10, SKY));
    const other = of(local(1, OWN), local(4, FOUND));
    const made = syncSettings(other, lead, ['masks'], 'A');
    expect(exposures(made)).toEqual([1, -10]);
    const again =
      made &&
      syncSettings({ ...EMPTY, steps: made.steps }, lead, ['masks'], 'A');
    expect(again).toBeNull();
  });
});

describe('what stays with its photo is told', () => {
  test('its own selection, its faces, another photo’s', () => {
    const photo = of(
      local(5, OWN),
      local(5, SKY),
      step('layer:face', {}),
      step('layer:adjust', { contrast: 5 }),
    );
    expect(leftBehind(photo).map(({ why, toolId }) => [why, toolId])).toEqual([
      ['selected', 'layer:adjust'],
      ['face', 'layer:face'],
    ]);
    expect(leftBehind(photo, ['tone'])).toEqual([]);
    expect(leftBehind(photo, ['masks'])).toHaveLength(1);
  });

  test('noise and picked colors are in their own parts', () => {
    expect(
      syncPartsOf(
        of(
          step('layer:noise-reduction', {}),
          step('layer:point-color', {}),
          step('layer:calibration', {}),
        ),
      ),
    ).toEqual(['profile', 'color', 'detail']);
  });
});

describe('a blur by depth', () => {
  const blur = (focalDepth: number, amount: number) =>
    step('layer:blur', { method: 'depth', focalDepth, amount });

  test('is in focus where each photo is: found there, or as it was', () => {
    const lead = of(blur(70, 30));
    const onto = syncSettings(EMPTY, lead, ['effects'], 'A');
    expect(onto?.steps[0].values).toMatchObject({
      method: 'depth',
      amount: 30,
    });
    expect(onto?.steps[0].values).not.toHaveProperty('focalDepth');
    const kept = syncSettings(of(blur(20, 5)), lead, ['effects'], 'A');
    expect(kept?.steps[0].values).toMatchObject({ focalDepth: 20, amount: 30 });
  });
});

describe('what comes with a crop', () => {
  test('lies on it as it did, not moved once more', () => {
    const gradient: AreaShape = {
      kind: 'linear',
      line: { x1: 0, y1: 0, x2: 0, y2: 0.5 },
    };
    const lead = of(
      step('layer:crop', { rect: { x: 0.5, y: 0, width: 0.5, height: 1 } }),
      local(-10, gradient),
    );
    const size = { width: 400, height: 300 };
    const made = syncSettings(EMPTY, lead, ['crop', 'masks'], 'A', { size });
    expect(made?.placed).toBe(true);
    expect(made?.steps.at(-1)?.values.maskSelection).toEqual(
      lead.steps[1].values.maskSelection,
    );
  });
});
