import { multiplyAffine, rotateAffine, translateAffine } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addCounts,
  addGuides,
  addSlice,
  type PhotoDocument,
  resizeCanvas,
  type Step,
  setMeasureScale,
  setRulerZero,
  settleOn,
} from '../../src';
import { mapLayout } from '../../src/canvas/layout-moved';
import { after, EMPTY } from '../fixtures';

const SIZE = { width: 400, height: 300 };

/** Guides at 100 and 60, a mark, a part of it to save, and the zero, each on a place of the photo. */
function measured(): PhotoDocument {
  let photo = after(
    EMPTY,
    addGuides(EMPTY, [
      { axis: 'x', at: 100 },
      { axis: 'y', at: 60 },
    ]),
  );
  photo = after(photo, addCounts(photo, [{ x: 120, y: 80 }]));
  photo = after(photo, setRulerZero(photo, { x: 40, y: 30 }));
  return after(
    photo,
    addSlice(photo, { box: { x: 100, y: 60, width: 50, height: 20 } }),
  );
}

const canvasStep = (toolId: string, values: Step['values']): Step => ({
  id: toolId,
  toolId,
  values,
  enabled: true,
});

const withStep = (photo: PhotoDocument, step: Step) =>
  settleOn(
    photo,
    {
      label: 'Canvas',
      steps: [step, ...photo.steps.filter(({ id }) => id !== step.id)],
      selection: photo.selection,
      result: undefined,
    },
    SIZE,
  );

const placesOf = ({ layout }: PhotoDocument) => ({
  guides: layout?.guides?.map(({ axis, at }) => [axis, at]),
  mark: layout?.counts?.[0].points[0],
  box: layout?.slices?.[0].box,
  zero: layout?.zero,
});

describe('what a layout places on the photo', () => {
  it('stays there when the photo is cropped, and when the crop is taken off', () => {
    const photo = measured();
    const cropped = withStep(
      photo,
      canvasStep('layer:crop', {
        area: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
        aspect: 'free',
      }),
    );
    expect(placesOf(cropped)).toEqual({
      guides: [
        ['x', 60],
        ['y', 30],
      ],
      mark: { x: 80, y: 50 },
      box: { x: 60, y: 30, width: 50, height: 20 },
      zero: { x: 0, y: 0 },
    });
    const off = settleOn(
      cropped,
      {
        label: 'Off',
        steps: cropped.steps.filter(({ toolId }) => toolId !== 'layer:crop'),
        selection: cropped.selection,
        result: undefined,
      },
      SIZE,
    );
    expect(placesOf(off)).toEqual(placesOf(photo));
  });

  it('turns with it: what was upright lies level', () => {
    const turned = withStep(
      measured(),
      canvasStep('layer:transform', { rotate: 90 }),
    );
    // A quarter clockwise of 400 × 300: (x, y) comes to (300 − y, x).
    expect(placesOf(turned)).toEqual({
      guides: [
        ['y', 100],
        ['x', 240],
      ],
      mark: { x: 220, y: 120 },
      box: { x: 220, y: 100, width: 20, height: 50 },
      zero: { x: 270, y: 40 },
    });
  });

  it('goes with the picture as the canvas grows', () => {
    const photo = measured();
    const grown = after(
      photo,
      resizeCanvas(photo, SIZE, {
        width: 500,
        height: 300,
        anchor: 'right',
      }),
    );
    expect(placesOf(grown).guides).toEqual([
      ['x', 200],
      ['y', 60],
    ]);
    expect(placesOf(grown).zero).toEqual({ x: 140, y: 30 });
  });

  it('is scaled with it, a length as long for real as it was', () => {
    let photo = measured();
    photo = after(
      photo,
      setMeasureScale(photo, { pixels: 120, length: 10, unit: 'µm' }),
    );
    const { layout = {} } = photo;
    const twice = mapLayout({ ...layout, bleed: 6 }, [2, 0, 0, 2, 0, 0], SIZE);
    expect(twice.guides?.map(({ at }) => at)).toEqual([200, 120]);
    expect(twice.scale).toEqual({ pixels: 240, length: 10, unit: 'µm' });
    expect(twice.bleed).toBe(12);
  });

  it('leaves a guide level or upright on a lean of a few degrees, on its middle', () => {
    const { layout = {} } = measured();
    const lean = multiplyAffine(
      translateAffine(10, 0),
      rotateAffine(5, 200, 150),
    );
    const [upright, level] = mapLayout(layout, lean, SIZE).guides ?? [];
    expect(upright.axis).toBe('x');
    expect(upright.at).toBeCloseTo(200 - 100 * Math.cos(Math.PI / 36) + 10, 1);
    expect(level.axis).toBe('y');
  });
});
