import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { blended, opened, stepsAt } from '../../layers/blend-pace';
import {
  call,
  decode,
  type Exported,
  exported,
  near,
  type Point,
  pasteFile,
  photos,
} from '../agent';

/*
 * A blend whose steps gather, in the files it goes into: each step is a
 * layer, so an SVG and a PDF hold it where the photo does
 * (docs/build/items/N-06.md).
 */

const PACE = {
  place: { start: 100, end: 0 },
  color: { start: 0, end: 80 },
};

const middles = async (page: Page, ids: string[]) =>
  (await stepsAt(page, ids)).map(({ x, y }): Point => [x / 1200, y / 800]);

test('eased by the agent it is the same in an SVG and a PDF, and opens again to go on with', async ({
  page,
}) => {
  await opened(page);
  const { from, steps } = await blended(page, 4, { pace: PACE });
  const were = await stepsAt(page, steps);
  const gaps = [200, ...were.map(({ x }) => x), 1000]
    .slice(1)
    .map((x, i, all) => x - (i ? all[i - 1] : 200));
  expect(gaps[0]).toBeLessThan(gaps[4] / 3);

  const places = await middles(page, steps);
  const looks = async (file: Exported) =>
    (await decode(page, file, places)).pixels;
  const photo = await looks(await exported(page));
  photo.forEach((color, i) => {
    expect(near(color, [were[i].red, 0, 0])).toBe(true);
  });
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString()).not.toContain('<image');
  (await looks(svg)).forEach((color, i) => {
    expect(near(color, photo[i])).toBe(true);
  });
  const pdf = (await exported(page, { format: 'pdf' })).bytes.toString(
    'latin1',
  );
  const levels = were.map(({ red }) => (red / 255).toFixed(2));
  const filled = [...pdf.matchAll(/([\d.]+) 0 0 rg/g)].map(([, r]) =>
    Number(r).toFixed(2),
  );
  for (const level of levels) expect(filled).toContain(level);

  const [{ photoId }] = await photos(page);
  const project = await exported(page, { photoId, format: 'project' });
  const again = await pasteFile(page, {
    name: 'blend.toollyst',
    mimeType: '',
    buffer: project.bytes,
  });
  expect(again).not.toBe(photoId);
  const change = (live: object) =>
    call(page, 'blend', {
      photoId: again,
      from,
      to: null,
      count: null,
      live: { action: 'change', ...live },
    });
  // Its count changed, it is as eased as it was.
  await change({ spacing: 'smooth' });
  await call(page, 'blend', {
    photoId: again,
    from,
    to: null,
    count: 4,
    live: { action: 'change', spacing: 'steps' },
  });
  expect(await looks(await exported(page, { photoId: again }))).toEqual(photo);
  await change({ pace: { all: { start: 0, end: 0 } } });
  const even = await decode(page, await exported(page, { photoId: again }), [
    [360 / 1200, 0.5],
    [520 / 1200, 0.5],
    [680 / 1200, 0.5],
    [840 / 1200, 0.5],
  ]);
  even.pixels.forEach((color, i) => {
    expect(near(color, [51 * (i + 1), 0, 0])).toBe(true);
  });
});
