import { addLayer, fitToBackground, type PhotoDocument } from '@photo/doc';
import { getTool } from '@photo/engine-tools';
import { expect, test } from 'vitest';

import { laidPictures } from '../src/check/laid-on';
import { qualityOf } from '../src/check/quality';
import { qualityNow } from '../src/check/quality-now';

/* What a picture put on a photo came with is its own, not a halo or a seam (docs/build/items/A-10.md). */

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'source' },
};
const add = (photo: PhotoDocument, toolId: string, values: object = {}) => {
  const tool = getTool(toolId);
  const edit =
    tool &&
    addLayer(photo, { toolId, name: tool.name, values: { ...values } }, []);
  if (!edit) throw new Error(toolId);
  return {
    photo: {
      ...photo,
      ...edit,
      groups: edit.groups ?? photo.groups,
    } as PhotoDocument,
    id: edit.result as string,
  };
};
const shownIn = (photo: PhotoDocument) =>
  photo.steps
    .filter(({ enabled }) => enabled)
    .map(({ toolId }) => toolId.slice('layer:'.length));
const off = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) => ({ ...step, enabled: false })),
});

test('it is told off the photo with the pictures alone, not what fits them or a masked one', () => {
  const graded = add(EMPTY, 'layer:adjust').photo;
  expect(laidPictures(graded, off(graded))).toBeNull();
  const { photo, id } = add(graded, 'layer:image', { source: ['a.png'] });
  const layer = photo.steps.find((step) => step.id === id)?.groupId ?? '';
  const edit = fitToBackground(photo, layer);
  const fitted = { ...photo, steps: edit?.steps ?? [] };
  const laid = laidPictures(fitted, off(fitted));
  expect(laid && shownIn(laid)).toContain('image');
  expect(laid && shownIn(laid)).not.toContain('harmonize');
  expect(laid && shownIn(laid)).not.toContain('adjust');
  // A new sky's picture is cut to the photo's own shapes.
  const masked = {
    ...photo,
    steps: photo.steps.map((step) =>
      step.id === id
        ? {
            ...step,
            values: {
              ...step.values,
              mask: 'rect',
              maskArea: { x: 0, y: 0, width: 1, height: 0.5 },
            },
          }
        : step,
    ),
  };
  expect(laidPictures(masked, off(masked))).toBeNull();
});

test('its own soft shading is no seam, and what is done to it still is', async () => {
  const [width, height] = [256, 192];
  const paint = (color: (x: number, y: number) => number[]) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        data.set([...color(x, y), 255], (y * width + x) * 4);
      }
    }
    return { width, height, data, frame: { width, height } };
  };
  // Not one color all over: that is a blank canvas, with no photo to judge.
  const wall = (x: number, y: number) => [150 + ((x + y) % 2), 152, 155];
  // From orange to violet, softly, across a ball.
  const ball = (x: number, y: number, by = 0) => {
    if (Math.hypot(x - 128, y - 96) > 80) return wall(x, y);
    const t = Math.min(1, Math.max(0, (x - 98) / 60));
    return [220 - 120 * t, 120 - 40 * t, 60 + 100 * t + by];
  };
  const { photo } = add(EMPTY, 'layer:image', { source: ['a.png'] });
  const look =
    (after: (x: number, y: number) => number[]) =>
    async (each: PhotoDocument) =>
      paint(
        each === photo
          ? after
          : each.steps.some(({ enabled }) => enabled)
            ? (x, y) => ball(x, y)
            : wall,
      );
  // Read against the bare wall it would be one.
  expect(qualityOf(paint(ball), paint(wall)).seam).not.toEqual([]);
  const fine = await qualityNow(photo, off(photo), look(ball));
  expect(fine.seam).toEqual([]);
  // A grade that stops in the middle of the wall.
  const graded = await qualityNow(
    photo,
    off(photo),
    look((x, y) => {
      const t = Math.min(1, Math.max(0, (24 - x) / 20 + 0.5));
      const [r, g, b] = ball(x, y);
      return [r + 90 * t, g - 60 * t, b - 80 * t];
    }),
  );
  expect(graded.seam).toHaveLength(1);
});
