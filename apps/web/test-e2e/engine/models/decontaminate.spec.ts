import { expect, test } from '../../fixtures';
import { addLayer, box, colorsAt, newCanvas, setValues, start } from '../agent';

/*
 * Select and Mask's Decontaminate Colors: a layer cut out with a soft
 * mask keeps no halo of the background it was cut from.
 */

test('decontaminating takes the soft edge’s colors from inside', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A layer of a red disk on green, as a photo of a subject on its
  // background: shown through a soft ellipse a little wider than the disk.
  const { layerId } = (await addLayer(page, 'layer:fill', {
    color: '#00c800',
  })) as { layerId: string };
  await addLayer(
    page,
    'layer:shape',
    {
      shape: 'ellipse',
      fill: '#dc1414',
      placement: box(0.27, 0.27, 0.46, 0.46),
    },
    layerId,
  );
  await setValues(page, layerId, {
    mask: 'ellipse',
    maskArea: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    maskFeather: 2,
  });
  // On the mask's edge, half shown.
  const edge: [number, number][] = [
    [0.75, 0.5],
    [0.5, 0.25],
  ];
  const before = await colorsAt(page, edge);
  for (const [r, g] of before) expect(g - r, `${before}`).toBeGreaterThan(40);

  await setValues(page, layerId, { maskDecontaminate: 100 });
  const after = await colorsAt(page, edge);
  for (const [i, [r, g]] of after.entries()) {
    expect(r - before[i][0], `${after}`).toBeGreaterThan(40);
    expect(g, `${after}`).toBeLessThan(before[i][1]);
  }
  // Inside and outside as they were.
  const [middle, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.05, 0.05],
  ]);
  expect(middle[0]).toBeGreaterThan(200);
  expect(Math.min(...corner)).toBeGreaterThan(250);
});
