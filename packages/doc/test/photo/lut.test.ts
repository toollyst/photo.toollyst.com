import { getTool } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import {
  LUT_TOOL,
  lutPlace,
  type PhotoDocument,
  putLut,
  type Step,
  startOver,
  takeLutOff,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

/*
 * Where a LUT goes (S-13): the photo has one of its own, in its place among
 * its other settings, changed rather than laid twice; on a document with no
 * photo at its bottom (a poster, an opened drawing) one on top of all it
 * shows.
 */

const WARM = { name: 'Warm', asset: 'lut-1' };
const COLD = { name: 'Cold', asset: 'lut-2' };

const put = (photo: PhotoDocument, lut = WARM, blank = false) =>
  after(photo, putLut(photo, lut, lutPlace(photo, blank)));
const luts = (photo: PhotoDocument): Step[] =>
  photo.steps.filter((step) => step.toolId === LUT_TOOL);
const step = (toolId: string, more: Partial<Step> = {}): Step => ({
  id: toolId,
  toolId,
  values: {},
  enabled: true,
  ...more,
});

describe('a LUT on a photo', () => {
  test('is the photo’s own, under its layers and among its settings', () => {
    const photo = add(
      {
        ...EMPTY,
        steps: [step('layer:color-grading'), step('layer:vignette')],
      },
      'layer:text',
    );
    const done = put(photo);
    expect(tools(done)).toEqual([
      'layer:color-grading',
      LUT_TOOL,
      'layer:vignette',
      'layer:board',
      'layer:text',
    ]);
    expect(luts(done)[0]).toMatchObject({ values: { lut: WARM } });
    expect(luts(done)[0].groupId).toBeUndefined();
    // The text stays picked: it isn't what changed.
    expect(done.selection).toEqual(photo.selection);
  });

  test('is changed by the next one, its strength kept', () => {
    const one = put(EMPTY);
    const weak = {
      ...one,
      steps: one.steps.map((each) => ({
        ...each,
        values: { ...each.values, opacity: 65 },
      })),
    };
    const two = put(weak, COLD);
    expect(luts(two)).toHaveLength(1);
    expect(luts(two)[0]).toMatchObject({
      id: luts(one)[0].id,
      values: { lut: COLD, opacity: 65 },
    });
  });

  test('shows again when it was hidden, and stays when it is locked', () => {
    const one = put(EMPTY);
    const hidden = {
      ...one,
      steps: one.steps.map((each) => ({ ...each, enabled: false })),
    };
    expect(luts(put(hidden, COLD))[0].enabled).toBe(true);
    const locked = {
      ...one,
      steps: one.steps.map((each) => ({ ...each, locked: true })),
    };
    expect(putLut(locked, COLD, lutPlace(locked, false))).toBeNull();
  });

  test('comes off as a step, none left behind', () => {
    const photo = { ...EMPTY, steps: [step('layer:adjust')] };
    const one = put(photo);
    const off = after(one, takeLutOff(one, luts(one)[0].id));
    expect(tools(off)).toEqual(['layer:adjust']);
    expect(takeLutOff(off, luts(one)[0].id)).toBeNull();
    // The panel's Reset, the same.
    expect(
      tools(
        after(
          one,
          startOver(one, [{ toolId: LUT_TOOL, key: 'opacity', value: 100 }]),
        ),
      ),
    ).toEqual(['layer:adjust']);
  });
});

describe('a LUT on a document with no photo at its bottom', () => {
  test('goes on top of all it shows, off every layer, whatever is picked', () => {
    const { photo } = layered(EMPTY, 'layer:text');
    for (const selection of [
      photo.selection,
      { kind: 'source' } as const,
      { kind: 'output' } as const,
    ]) {
      const done = put({ ...photo, selection }, WARM, true);
      expect(tools(done)).toEqual(['layer:board', 'layer:text', LUT_TOOL]);
      const [lut] = luts(done);
      expect(lut.groupId).toBeUndefined();
      expect(done.selection).toEqual({ kind: 'step', stepId: lut.id });
    }
  });

  test('changes the one on top, under the export', () => {
    const { photo } = layered(EMPTY, 'layer:text');
    const exported = {
      ...photo,
      steps: [...photo.steps, step('layer:encode')],
    };
    const one = put(exported, WARM, true);
    expect(tools(one).slice(-2)).toEqual([LUT_TOOL, 'layer:encode']);
    const two = put(one, COLD, true);
    expect(luts(two)).toHaveLength(1);
    expect(luts(two)[0].values.lut).toEqual(COLD);
    // Something laid over it since: a new one, over that too.
    const covered = add(two, 'layer:shape');
    expect(luts(put(covered, WARM, true))).toHaveLength(2);
    expect(getTool(LUT_TOOL)).toBeDefined();
  });

  test('leaves one with a mask as it is: a part of the picture’s', () => {
    const one = put(EMPTY, WARM, true);
    const masked = {
      ...one,
      steps: one.steps.map((each) => ({
        ...each,
        values: { ...each.values, mask: 'ellipse' },
      })),
    };
    expect(luts(put(masked, COLD, true))).toHaveLength(2);
  });
});
