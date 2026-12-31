import type { Page } from '@playwright/test';

import { expect, type TestFile, test } from '../../fixtures';
import { addLayer, call, openImage, setValues } from '../agent';
import { startWithEveryModel } from './every-model';
import { rgbPng } from './noise';

/*
 * `check` on what was moved and what was filled (S-47): a thing's own edge
 * and texture like that round it are nothing to say; what it brought along
 * of its old background, and a smudge where it was, are.
 */

const [W, H] = [2400, 1600];
/** The ball: on the bare road, left; it goes over to the meadow, right. */
const BALL = { x: 640, y: 800, across: 240, down: 160 };
const BY = { x: 1100, y: -100 };

/** A road with fine grain, a meadow of tufts from the middle on, and a ball with a dark rim. */
function ballPhoto(): TestFile {
  const pixels = Buffer.alloc((1 + W * 3) * H);
  let seed = 5;
  const tufts = Uint8Array.from({ length: 600 * 200 }, () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >> 16) % 80;
  });
  for (let y = 0; y < H; y++) {
    let at = y * (1 + W * 3) + 1;
    for (let x = 0; x < W; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grain = (seed >> 16) % 40;
      const far = Math.hypot(
        (x - BALL.x) / BALL.across,
        (y - BALL.y) / BALL.down,
      );
      const tuft = tufts[(y >> 3) * 600 + (x >> 2)];
      const rgb =
        far <= 1
          ? far > 0.94
            ? [40, 20, 20]
            : [210, 60 + grain / 4, 50]
          : x < W / 2
            ? [170 + grain, 170 + grain, 178 + grain]
            : [40 + tuft, 80 + tuft, 20 + tuft / 2 + grain / 4];
      for (const value of rgb) pixels[at++] = value;
    }
  }
  return rgbPng('ball.png', W, H, pixels);
}

/** The ball gone round, `wide` pixels off its edge. */
const round = (wide: number) => ({
  x: (BALL.x - BALL.across - wide) / W,
  y: (BALL.y - BALL.down - wide) / H,
  width: (2 * (BALL.across + wide)) / W,
  height: (2 * (BALL.down + wide)) / H,
});

const move = (page: Page, wide: number, values = {}) =>
  addLayer(page, 'layer:patch', {
    mode: 'move',
    mask: 'ellipse',
    maskArea: round(wide),
    maskFeather: 0,
    byX: (BY.x / H) * 100,
    byY: (BY.y / H) * 100,
    match: 0,
    fill: 'model',
    detail: 100,
    spare: 1,
    ...values,
  });

type Finding = {
  issue: string;
  area?: { x: number; y: number; width: number; height: number };
  texture?: number;
};

/** What `check` says of the photo's edges and texture. */
async function said(page: Page): Promise<Finding[]> {
  const { findings } = await call(page, 'check', { photoId: null });
  return (findings as Finding[]).filter(({ issue }) =>
    ['halo', 'seam', 'flattened'].includes(issue),
  );
}

const middle = ({ area }: Finding) => {
  if (!area) throw new Error('no area');
  return [(area.x + area.width / 2) * W, (area.y + area.height / 2) * H];
};

for (const { how, values } of [
  { how: 'moved', values: {} },
  {
    how: 'moved, turned and larger',
    values: { turn: 25, scaleX: 130, scaleY: 130 },
  },
]) {
  test(`cleanly ${how}, a thing's own rim and the road filled where it was are nothing to say; road brought along is`, async ({
    page,
  }) => {
    await startWithEveryModel(page, { items: ['erase'] });
    await openImage(page, ballPhoto());
    // Just inside its edge: on it, a line of the road as thin as a pixel comes too.
    const { stepId } = await move(page, -3, values);
    expect(await said(page)).toEqual([]);

    await setValues(page, stepId as string, null, {
      'layer.maskArea': round(9),
    });
    const found = await said(page);
    expect(found.length).toBeGreaterThan(0);
    for (const one of found) {
      expect(one.issue).toBe('halo');
      const [x, y] = middle(one);
      expect(Math.abs(x - BALL.x - BY.x)).toBeLessThan(400);
      expect(Math.abs(y - BALL.y - BY.y)).toBeLessThan(400);
    }
  });
}

test('a smudge where a thing was is said, and how much of the texture round it is there', async ({
  page,
}) => {
  await startWithEveryModel(page, { items: ['erase'] });
  await openImage(page, ballPhoto());
  const { stepId } = await call(page, 'retouch', {
    photoId: null,
    kind: 'remove',
    strokes: null,
    box: Object.values(round(10)),
    stepId: null,
    by: null,
  });
  expect(await said(page)).toEqual([]);
  await setValues(page, stepId as string, null, { 'layer.detail': 0 });
  const [found, ...more] = await said(page);
  expect(more).toEqual([]);
  expect(found.issue).toBe('flattened');
  expect(found.texture).toBeLessThan(30);
  const [x, y] = middle(found);
  expect(Math.abs(x - BALL.x)).toBeLessThan(150);
  expect(Math.abs(y - BALL.y)).toBeLessThan(150);
});
