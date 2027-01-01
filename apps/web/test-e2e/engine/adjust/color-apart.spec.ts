import { expect, test } from '../../fixtures';
import { addLayer, box, colorsAt, newCanvas, setValues, start } from '../agent';

/*
 * Colors near a picked one brought together, and a curve that leaves colors
 * as strong as they were (docs/build/items/N-30.md).
 */

const strength = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b);

test('two reds of a skin come together, and a blue stays', async ({ page }) => {
  await start(page);
  await newCanvas(page, 300, 100, '#d9a184');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#dc9077',
    placement: box(0.34, 0, 0.33, 1),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#3050c0',
    placement: box(0.67, 0, 0.33, 1),
  });
  const points: [number, number][] = [
    [0.1, 0.5],
    [0.5, 0.5],
    [0.9, 0.5],
  ];
  const before = await colorsAt(page, points);
  await addLayer(page, 'layer:point-color', {
    color: '#d9a184',
    variance: -100,
  });
  const after = await colorsAt(page, points);
  const apart = ([a, b]: number[][]) =>
    Math.abs(a[0] - a[2] - (b[0] - b[2])) +
    Math.abs(a[1] - a[2] - (b[1] - b[2]));
  expect(apart(before)).toBeGreaterThan(8);
  expect(apart(after)).toBeLessThan(5);
  // Each as light as it was.
  expect(after[1][1]).toBeLessThan(after[0][1]);
  expect(after[2]).toEqual(before[2]);
});

test('a curve of more contrast, its colors as strong as before', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#b06048');
  const at: [number, number][] = [[0.5, 0.5]];
  const [before] = await colorsAt(page, at);
  const S = [0, 0, 0.25, 0.12, 0.75, 0.88, 1, 1];
  const line = [0, 0, 1, 1];
  const { stepId } = await addLayer(page, 'layer:curve', {
    curve: { rgb: S, red: line, green: line, blue: line },
  });
  const [full] = await colorsAt(page, at);
  await setValues(page, stepId as string, { refine: 0 });
  const [kept] = await colorsAt(page, at);
  expect(strength(full)).toBeGreaterThan(strength(before) + 15);
  expect(Math.abs(strength(kept) - strength(before))).toBeLessThan(
    (strength(full) - strength(before)) / 2,
  );
});
