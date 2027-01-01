import { describe, expect, it } from 'vitest';

import {
  clippingStepOf,
  openClippingPath,
  photoClippingPath,
  readDocument,
  savedDocument,
  setClippingPath,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 200, height: 100 };
const BOX = { x: 0.25, y: 0.5, width: 0.5, height: 0.25, rotation: 0 };

const withShape = (shape = 'rect') => {
  const { photo } = layered(EMPTY, 'layer:shape', {
    values: { shape, placement: BOX },
  });
  const step = photo.steps.find(({ toolId }) => toolId === 'layer:shape');
  return { photo, id: step?.id ?? '' };
};

describe('the path a photo’s files are cut out by', () => {
  it('is a shape’s outline, where it is on the photo', () => {
    const { photo, id } = withShape();
    expect(photoClippingPath(photo, FRAME)).toBeNull();
    const cut = after(photo, setClippingPath(photo, id));
    const path = photoClippingPath(cut, FRAME);
    const places = path?.path[0].points.map(({ x, y }) => [
      Math.round(x * 1e6) / 1e6,
      Math.round(y * 1e6) / 1e6,
    ]);
    expect(places).toHaveLength(4);
    expect(places).toEqual(
      expect.arrayContaining([
        [0.25, 0.5],
        [0.75, 0.5],
        [0.75, 0.75],
        [0.25, 0.75],
      ]),
    );
    expect(setClippingPath(cut, id)).toBeNull();
    const none = after(cut, setClippingPath(cut, null));
    expect(photoClippingPath(none, FRAME)).toBeNull();
    expect(none.layout?.clippingPath).toBeUndefined();
  });

  it('is none of a line, nor of one that is gone', () => {
    const line = withShape('line');
    expect(setClippingPath(line.photo, line.id)).toBeNull();
    const { photo, id } = withShape();
    const cut = after(photo, setClippingPath(photo, id));
    const gone = { ...cut, steps: cut.steps.filter((step) => step.id !== id) };
    expect(clippingStepOf(gone)).toBeNull();
    expect(photoClippingPath(gone, FRAME)).toBeNull();
  });

  it('comes with a file as a hidden path, and goes out as it came', () => {
    const clipping = {
      name: 'Cut line',
      evenOdd: false,
      path: [
        {
          closed: true,
          points: [
            { x: 0.1, y: 0.2 },
            { x: 0.9, y: 0.2, out: { x: 0.95, y: 0.5 } },
            { x: 0.5, y: 0.8 },
          ],
        },
      ],
    };
    const made = openClippingPath(EMPTY, clipping);
    const photo = after(EMPTY, made);
    const step = photo.steps.find(({ id }) => id === made?.result);
    expect(step).toMatchObject({ name: 'Cut line', enabled: false });
    const kept = readDocument(JSON.parse(JSON.stringify(savedDocument(photo))));
    expect(kept && photoClippingPath(kept, FRAME)).toMatchObject({
      name: 'Cut line',
      evenOdd: false,
    });
    const [{ points }] = photoClippingPath(photo, FRAME)?.path ?? [];
    expect(points[1].out?.x).toBeCloseTo(0.95, 6);
    expect(points[2]).toMatchObject({ x: 0.5, y: 0.8 });
  });
});
