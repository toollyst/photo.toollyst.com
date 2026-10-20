import { type Rect, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import { cropFrame, keepLayersOnCrop, type PhotoDocument } from '../src';
import { add, EMPTY, layered } from './fixtures';

const PHOTO = { width: 2000, height: 1000 };

const crop = (photo: PhotoDocument, values: Record<string, unknown>) =>
  add(photo, 'layer:crop', { values });

const placementOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  const tool = step && getTool(step.toolId);
  if (!step || !tool) throw new Error('no step');
  return valuesOf(tool, step).placement as Rect;
};

/** A box's corners in the photo's pixels, through the layers' frame. */
const pixels = (
  box: { x: number; y: number; width: number; height: number },
  frame: { x: number; y: number; width: number; height: number },
) => ({
  x: Math.round(frame.x + box.x * frame.width),
  y: Math.round(frame.y + box.y * frame.height),
  width: Math.round(box.width * frame.width),
  height: Math.round(box.height * frame.height),
});

describe('layers on a crop', () => {
  it('finds the picture the layers draw on, through crops and their ratio', () => {
    expect(cropFrame(EMPTY, PHOTO)).toEqual({ x: 0, y: 0, ...PHOTO });
    const half = crop(EMPTY, {
      area: { x: 0.5, y: 0, width: 0.5, height: 1 },
      aspect: 'free',
    });
    expect(cropFrame(half, PHOTO)).toEqual({
      x: 1000,
      y: 0,
      width: 1000,
      height: 1000,
    });
    // A fixed ratio shrinks the area round its middle, as the crop draws it.
    const square = crop(EMPTY, {
      area: { x: 0, y: 0, width: 1, height: 1 },
      aspect: '1:1',
    });
    expect(cropFrame(square, PHOTO)).toEqual({
      x: 500,
      y: 0,
      width: 1000,
      height: 1000,
    });
  });

  it('keeps a layer on its pixels when a crop comes in after it', () => {
    const { photo: start, id } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'ellipse',
        placement: { x: 0.6, y: 0.2, width: 0.1, height: 0.2, rotation: 0 },
      },
    });
    const before = cropFrame(start, PHOTO);
    const cropped = crop(start, {
      area: { x: 0.5, y: 0, width: 0.5, height: 1 },
      aspect: 'free',
    });
    const kept = { ...cropped, steps: keepLayersOnCrop(start, cropped, PHOTO) };
    const after = cropFrame(kept, PHOTO);
    if (!before || !after) throw new Error('no frame');
    // The circle is still a circle, on the same pixels of the photo.
    expect(pixels(placementOf(kept, id), after)).toEqual(
      pixels(placementOf(start, id), before),
    );
    // Without it, the crop squeezes it into the new frame.
    expect(placementOf(cropped, id)).toEqual(placementOf(start, id));
  });

  it('keeps it in place when the crop changes and when it goes', () => {
    const { photo: start, id } = layered(
      crop(EMPTY, {
        area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
        aspect: 'free',
      }),
      'layer:text',
      {
        values: {
          position: 'free',
          placement: { x: 0.2, y: 0.4, width: 0.6, height: 0.2, rotation: 0 },
        },
      },
    );
    const cropId = start.steps[0].id;
    const tool = getTool('layer:crop');
    if (!tool) throw new Error('no crop');
    const wider: PhotoDocument = {
      ...start,
      steps: start.steps.map((step) =>
        step.id === cropId
          ? {
              ...step,
              values: {
                ...step.values,
                area: { x: 0, y: 0, width: 1, height: 1 },
              },
            }
          : step,
      ),
    };
    const kept = { ...wider, steps: keepLayersOnCrop(start, wider, PHOTO) };
    const frame = (photo: PhotoDocument) => {
      const found = cropFrame(photo, PHOTO);
      if (!found) throw new Error('no frame');
      return found;
    };
    expect(valuesOf(tool, kept.steps[0]).area).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    expect(pixels(placementOf(kept, id), frame(kept))).toEqual(
      pixels(placementOf(start, id), frame(start)),
    );
    // The crop gone: the same pixels again.
    const gone = { ...start, steps: start.steps.slice(1) };
    const back = { ...gone, steps: keepLayersOnCrop(start, gone, PHOTO) };
    expect(pixels(placementOf(back, id), frame(back))).toEqual(
      pixels(placementOf(start, id), frame(start)),
    );
  });

  it('leaves text in a fixed spot there, and everything else as it is', () => {
    const { photo: start, id } = layered(EMPTY, 'layer:text', {
      values: { position: 'bottom' },
    });
    const cropped = crop(start, {
      area: { x: 0, y: 0, width: 0.5, height: 0.5 },
      aspect: 'free',
    });
    const kept = { ...cropped, steps: keepLayersOnCrop(start, cropped, PHOTO) };
    const valuesAt = (photo: PhotoDocument) => {
      const step = photo.steps.find((each) => each.id === id);
      const tool = getTool('layer:text');
      if (!step || !tool) throw new Error('no text');
      return valuesOf(tool, step);
    };
    // A caption at the foot stays at the foot of the new frame, its letters
    // as big on the photo as they were: half the frame, twice the share.
    expect(valuesAt(kept).position).toBe('bottom');
    expect(valuesAt(kept).size).toBeCloseTo(
      (valuesAt(start).size as number) * 2,
    );
    // No crop changed: the steps as they are.
    expect(keepLayersOnCrop(start, start, PHOTO)).toBe(start.steps);
  });
});
