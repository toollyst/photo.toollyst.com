import { describe, expect, it } from 'vitest';

import {
  createTrimMarks,
  fitArtboard,
  layerCanvas,
  type PhotoDocument,
  pathStepOf,
  revealAll,
  type Step,
  setArtboards,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * The canvas the layers draw on, from the document: a 24 MP photo cropped,
 * resized or turned is known at full size at once, before the worker has
 * drawn it and while it shows a preview (RT-184).
 */

const SOURCE = { width: 6000, height: 4000 };

const step = (id: string, kind: string, values: Step['values']): Step => ({
  id,
  toolId: `layer:${kind}`,
  values,
  enabled: true,
});

const withSteps = (...steps: Step[]): PhotoDocument => ({
  ...EMPTY,
  steps,
});

/** The left half of the photo, the top three quarters: 3000 × 3000. */
const CROP = step('crop', 'crop', {
  area: { x: 0, y: 0, width: 0.5, height: 0.75 },
});

describe('layerCanvas', () => {
  it('is the photo with no canvas steps', () => {
    expect(layerCanvas(EMPTY, SOURCE)).toEqual(SOURCE);
  });

  it('crops, resizes and turns as their renderers do, in turn', () => {
    expect(layerCanvas(withSteps(CROP), SOURCE)).toEqual({
      width: 3000,
      height: 3000,
    });
    const resized = withSteps(
      step('resize', 'resize', { mode: 'scale', scale: 40 }),
    );
    expect(layerCanvas(resized, SOURCE)).toEqual({ width: 2400, height: 1600 });
    const turned = withSteps(step('turn', 'transform', { rotate: 90 }));
    expect(layerCanvas(turned, SOURCE)).toEqual({ width: 4000, height: 6000 });
    // 3000 × 3000, then 1500 × 1500, then tilted 10° on a grown canvas.
    const all = withSteps(
      CROP,
      step('resize', 'resize', { mode: 'longest', longest: 1500 }),
      step('turn', 'transform', { rotate: 270, angle: 10, edges: 'expand' }),
    );
    expect(layerCanvas(all, SOURCE)).toEqual({ width: 1738, height: 1738 });
    const sized = withSteps(
      ...all.steps,
      step('canvas', 'canvas', { width: 2000, height: 1800 }),
    );
    expect(layerCanvas(sized, SOURCE)).toEqual({ width: 2000, height: 1800 });
  });

  it('leaves out a border: a layer, not the canvas under the layers', () => {
    const framed = withSteps(CROP, step('border', 'border', { size: 10 }));
    expect(layerCanvas(framed, SOURCE)).toEqual({ width: 3000, height: 3000 });
  });

  it('skips a step that is off', () => {
    const off = withSteps({ ...CROP, enabled: false });
    expect(layerCanvas(off, SOURCE)).toEqual(SOURCE);
  });

  it('takes the drawn size of a step only drawing sizes, or none', () => {
    const trimmed = withSteps(step('trim', 'trim', {}), CROP);
    expect(layerCanvas(trimmed, SOURCE)).toBeNull();
    // Trimmed to 5000 × 3000 when drawn; then the crop of that.
    expect(
      layerCanvas(trimmed, SOURCE, (each) =>
        each.id === 'trim' ? { width: 5000, height: 3000 } : null,
      ),
    ).toEqual({ width: 2500, height: 2250 });
  });
});

/** A shape reaching 10% past the canvas's right and bottom. */
const overhanging = (photo: PhotoDocument) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      placement: { x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0 },
    },
  });

describe('edits that write pixels, on the canvas the document says', () => {
  for (const [name, canvasStep, canvas] of [
    ['a crop', CROP, { width: 3000, height: 3000 }],
    [
      'a resize',
      step('resize', 'resize', { mode: 'scale', scale: 40 }),
      { width: 2400, height: 1600 },
    ],
    [
      'a rotation',
      step('turn', 'transform', { rotate: 90 }),
      { width: 4000, height: 6000 },
    ],
  ] as const) {
    it(`Reveal All, Fit Artboard and Trim Marks after ${name}`, () => {
      const { photo, id } = overhanging(withSteps(canvasStep));
      const frame = layerCanvas(photo, SOURCE);
      expect(frame).toEqual(canvas);
      if (!frame) return;

      expect(revealAll(photo, frame)?.result).toEqual({
        width: Math.round(canvas.width * 1.1),
        height: Math.round(canvas.height * 1.1),
      });

      const paged = after(
        photo,
        setArtboards(photo, [
          {
            name: 'Page',
            x: 0,
            y: 0,
            width: canvas.width,
            height: canvas.height,
          },
        ]),
      );
      const fitted = fitArtboard(paged, frame, 0, [id]);
      // Round the shape, kept on the canvas: its left half and top half.
      expect(fitted?.result).toMatchObject({
        x: canvas.width / 2,
        y: canvas.height / 2,
        width: canvas.width / 2,
        height: canvas.height / 2,
      });

      const marks = createTrimMarks(photo, frame, [id], { length: 24 });
      const done = after(photo, marks);
      const path = pathStepOf(done, marks?.result ?? '');
      const points = (path?.path ?? []).flatMap((subpath) =>
        subpath.points.map((p) => ({
          x: (path?.placement.x ?? 0) + p.x * (path?.placement.width ?? 0),
          y: (path?.placement.y ?? 0) + p.y * (path?.placement.height ?? 0),
        })),
      );
      // Each mark 24 px long, 8 px (a twelfth of an inch) off the art's
      // corner: the art's top at half the canvas, its right at 110%.
      const top = Math.min(...points.map((p) => p.y)) * frame.height;
      const right = Math.max(...points.map((p) => p.x)) * frame.width;
      expect(top).toBeCloseTo(canvas.height / 2 - 32, 1);
      expect(right).toBeCloseTo(canvas.width * 1.1 + 32, 1);
    });
  }
});
