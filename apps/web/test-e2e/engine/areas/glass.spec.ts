import { expect, test } from '../../fixtures';
import { behindGlass, LAMP, lighter } from '../../retouch/fill/glass';
import { addLayer, openImage, setValues, start } from '../agent';

/* A reflection taken off as an agent asks for it (docs/build/items/N-30.md). */

test('a reflection is less by as much as asked; at none the photo is as it was', async ({
  page,
}) => {
  await start(page);
  await openImage(page, behindGlass('window.png'));
  const before = await lighter(page);
  const { stepId } = (await addLayer(page, 'layer:inpaint', {
    fill: 'reflection',
    mask: 'ellipse',
    maskArea: LAMP,
    maskFeather: 0,
  })) as { stepId: string };
  const all = await lighter(page);
  expect(Math.abs(all)).toBeLessThan(before / 2);
  await setValues(page, stepId, { reduce: 50 });
  const half = await lighter(page);
  expect(half).toBeGreaterThan(all + 5);
  expect(half).toBeLessThan(before - 5);
  await setValues(page, stepId, { reduce: 0 });
  expect(await lighter(page)).toBe(before);
});
