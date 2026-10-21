import { expect, test } from '../fixtures';
import {
  addLayer,
  colorsAt,
  newCanvas,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * Lightroom's Effects panel by hand: the vignette's styles (Paint overlay,
 * Highlight priority, Color priority, with Highlights) and the grain's
 * Roughness.
 */

const CORNER: Point = [0.5 / 400, 0.5 / 300];
const MIDDLE: Point = [0.5, 0.5];

test('a vignette darkens by stops in highlight priority, where paint overlay mixes in black', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  const { stepId } = await addLayer(page, 'layer:vignette', {
    amount: 100,
    size: 30,
    softness: 50,
  });
  const [painted, middle] = await colorsAt(page, [CORNER, MIDDLE]);
  expect(painted[0], `${painted}`).toBeLessThan(10);
  expect(Math.min(...middle)).toBeGreaterThan(250);

  await setValues(page, stepId as string, { style: 'highlight' });
  const [stops] = await colorsAt(page, [CORNER]);
  // Three stops down in linear light: a gray, not black.
  expect(stops[0], `${stops}`).toBeGreaterThan(80);
  expect(stops[0]).toBeLessThan(120);

  // Lightening a red: color priority keeps it red, highlight priority clips it pale.
  await newCanvas(page, 400, 300, '#c83c28');
  const lighten = await addLayer(page, 'layer:vignette', {
    amount: -100,
    size: 30,
    softness: 50,
    style: 'color',
  });
  const [kept] = await colorsAt(page, [CORNER]);
  expect(kept[0], `${kept}`).toBeGreaterThan(250);
  expect(kept[1], `${kept}`).toBeLessThan(100);
  await setValues(page, lighten.stepId as string, { style: 'highlight' });
  const [clipped] = await colorsAt(page, [CORNER]);
  expect(clipped[1], `${clipped}`).toBeGreaterThan(140);
});

test('rough grain clumps, where even grain changes pixel by pixel', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#808080');
  const { stepId } = await addLayer(page, 'layer:grain', {
    amount: 100,
    size: 1,
    seed: 5,
  });
  // A grid of pixels, and the pixel right of each.
  const grid = (dx: number): Point[] =>
    Array.from({ length: 100 }, (_, k) => [
      (20 + (k % 10) * 36 + dx + 0.5) / 400,
      (20 + Math.floor(k / 10) * 36 + 0.5) / 400,
    ]);
  const POINTS = [...grid(0), ...grid(1)];
  const correlation = async () => {
    const reds = (await colorsAt(page, POINTS)).map(([red]) => red);
    const a = reds.slice(0, 100);
    const b = reds.slice(100);
    const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
    const ma = mean(a);
    const mb = mean(b);
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < 100; i++) {
      ab += (a[i] - ma) * (b[i] - mb);
      aa += (a[i] - ma) ** 2;
      bb += (b[i] - mb) ** 2;
    }
    return ab / Math.sqrt(aa * bb);
  };
  const even = await correlation();
  await setValues(page, stepId as string, { roughness: 100 });
  const rough = await correlation();
  expect(rough, `${even} → ${rough}`).toBeGreaterThan(even + 0.25);
});
