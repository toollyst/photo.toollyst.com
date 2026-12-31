import { describe, expect, it } from 'vitest';

import {
  insertStep,
  modelOver,
  type PhotoDocument,
  pictureWithout,
  type Reset,
  resetEdit,
  setToolProp,
  settleOn,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

const SOURCE = { width: 200, height: 100 };

const set = (
  photo: PhotoDocument,
  toolId: string,
  key: string,
  value: unknown,
) =>
  after(
    photo,
    setToolProp(photo, { toolId, path: `layer.${key}`, value, others: [] }),
  );

const without = (photo: PhotoDocument, reset: Reset) =>
  pictureWithout(photo, reset, { source: SOURCE, frame: SOURCE });

const ADJUST = 'layer:adjust';
const exposure = { toolId: ADJUST, key: 'exposure', value: 0 };
const contrast = { toolId: ADJUST, key: 'contrast', value: 0 };

describe('the photo without a value', () => {
  const photo = set(set(EMPTY, ADJUST, 'exposure', 35), ADJUST, 'contrast', 20);

  it('is what its reset button makes, for a value, a group and a layer’s settings', () => {
    const { photo: laid, id } = layered(photo, 'layer:shape', {
      values: { fill: '#ff0000', strokeWidth: 4 },
    });
    const resets: Reset[] = [
      { values: [exposure] },
      { values: [exposure, contrast] },
      { values: [exposure, contrast], over: true },
      { stepId: id, what: { keys: ['strokeWidth'] } },
      { stepId: id, what: { within: ['strokeWidth', 'fill'] } },
    ];
    for (const reset of resets) {
      const edit = resetEdit(laid, reset, SOURCE);
      if (!edit) throw new Error('nothing to do');
      const { steps, groups } = settleOn(laid, edit, SOURCE);
      expect(without(laid, reset)).toEqual({ document: { steps, groups } });
    }
    expect(without(photo, { values: [exposure] })).toMatchObject({
      document: { steps: [{ values: { exposure: 0, contrast: 20 } }] },
    });
  });

  it('keeps what is laid over the photo on its place as a value that moves it is left out', () => {
    const { photo: laid } = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    const turned = after(
      laid,
      insertStep(laid, {
        toolId: 'layer:transform',
        index: 0,
        others: [],
        values: { rotate: 90 },
      }),
    );
    const left = without(turned, {
      values: [{ toolId: 'layer:transform', key: 'rotate', value: 0 }],
    });
    if (!left || !('document' in left)) throw new Error('not drawn');
    expect(left.document.steps.at(-1)?.values.placement).not.toEqual(
      turned.steps.at(-1)?.values.placement,
    );
  });

  it('is nothing where it is where it starts, or there is no such value', () => {
    expect(without(EMPTY, { values: [exposure] })).toBeNull();
    expect(
      without(photo, {
        values: [{ toolId: ADJUST, key: 'saturation', value: 0 }],
      }),
    ).toBeNull();
    expect(without(photo, { stepId: 'gone', what: { keys: ['fill'] } })).toBe(
      null,
    );
  });

  it('says which layer over it has a model that would look again', () => {
    const cut = add(photo, 'layer:cutout');
    expect(without(cut, { values: [exposure] })).toMatchObject({
      model: { toolId: 'layer:cutout' },
    });
    // Under the value it saw what it sees now, and its own mask too.
    const over = set(add(EMPTY, 'layer:cutout'), 'layer:vignette', 'size', 10);
    const vignette = {
      toolId: 'layer:vignette',
      key: 'size',
      value: 50,
    };
    expect(tools(over).at(-1)).toBe('layer:vignette');
    expect(without(over, { values: [vignette] })).toMatchObject({
      document: {},
    });
    const { photo: masked, id } = layered(EMPTY, ADJUST, {
      values: { exposure: 10, mask: 'subject' },
    });
    expect(
      without(masked, { stepId: id, what: { keys: ['exposure'] } }),
    ).toMatchObject({ document: {} });
  });

  it('says so of a layer whose mask looks at what is on it', () => {
    const { photo: shape, id } = layered(EMPTY, 'layer:shape', {
      values: { fill: '#ff0000' },
    });
    const board = shape.steps.find((step) => step.toolId === 'layer:board');
    const masked = {
      ...shape,
      steps: shape.steps.map((step) =>
        step === board
          ? { ...step, values: { ...step.values, mask: 'subject' } }
          : step,
      ),
    };
    expect(
      without(masked, { stepId: id, what: { keys: ['fill'] } }),
    ).toMatchObject({ model: { id: board?.id } });
    expect(modelOver(masked, masked)).toBeNull();
  });
});
