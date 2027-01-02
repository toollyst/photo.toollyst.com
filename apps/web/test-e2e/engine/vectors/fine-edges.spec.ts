import { expect, test } from '../../fixtures';
import { addLayer, box, newCanvas, output, start } from '../agent';

/*
 * On a picture as small as an icon each edge pixel is seen: how much of it
 * an outline covers is counted, not guessed from a few samples (R-01).
 */

const SIDE = 32;
/** A star of 24 thin points, in 0–1 of the picture. */
const STAR = Array.from({ length: 48 }, (_, i) => {
  const r = i % 2 ? 0.2 : 0.46;
  const angle = (i / 48) * Math.PI * 2 + 0.07;
  return { x: 0.5 + r * Math.cos(angle), y: 0.5 + r * Math.sin(angle) };
});

/** How much of pixel (x, y) the star covers, by 32 × 32 points in it. */
function covered(x: number, y: number) {
  const n = 32;
  let inside = 0;
  for (let k = 0; k < n * n; k++) {
    const px = (x + ((k % n) + 0.5) / n) / SIDE;
    const py = (y + (Math.floor(k / n) + 0.5) / n) / SIDE;
    let isIn = false;
    for (let i = 0, j = STAR.length - 1; i < STAR.length; j = i++) {
      const [a, b] = [STAR[i], STAR[j]];
      if (
        a.y > py !== b.y > py &&
        px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x
      ) {
        isIn = !isIn;
      }
    }
    if (isIn) inside++;
  }
  return (inside / (n * n)) * 255;
}

test('a small picture’s outlines cover each pixel as much as they do', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, SIDE, SIDE, 'transparent');
  await addLayer(page, 'layer:path', {
    path: [
      {
        closed: true,
        points: STAR.map((point) => ({ ...point, in: null, out: null })),
      },
    ],
    placement: box(0, 0, 1, 1),
    fill: '#000000',
    strokeWidth: 0,
  });
  const at = Array.from({ length: SIDE * SIDE }, (_, i) => ({
    x: i % SIDE,
    y: Math.floor(i / SIDE),
  }));
  const { pixels } = await output(
    page,
    at.map(({ x, y }) => [(x + 0.5) / SIDE, (y + 0.5) / SIDE]),
  );
  const apart = at.map(({ x, y }, i) => Math.abs(pixels[i][3] - covered(x, y)));
  expect(Math.max(...apart)).toBeLessThanOrEqual(16);
  expect(
    apart.reduce((sum, each) => sum + each, 0) / apart.length,
  ).toBeLessThan(1);
});
