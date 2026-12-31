import { expect, photo, test } from '../../fixtures';
import {
  addLayer,
  call,
  openImage,
  output,
  photoOf,
  refused,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * One photo's layers used on all the others. Ported from batch.spec.ts,
 * without its screens.
 */

test('steps copy to every other photo, each its own change to undo', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, photo('a.png'));
  const b = await openImage(page, photo('b.png'));
  const c = await openImage(page, photo('c.png'));
  await addLayer(page, 'layer:resize', null, null, a);
  const copied = await call(page, 'copy_to_all_photos', { photoId: a });
  expect(copied.photos).toEqual([
    expect.objectContaining({ photoId: b, changed: true }),
    expect.objectContaining({ photoId: c, changed: true }),
  ]);
  for (const photoId of [b, c]) {
    expect(textOf((await photoOf(page, photoId)).canvas)).toContain(
      'layer:resize',
    );
    expect(await output(page, [], photoId)).toMatchObject({
      width: 160,
      height: 100,
    });
  }
  await undo(page, b);
  expect((await photoOf(page, b)).canvas).toBeUndefined();
  expect(textOf((await photoOf(page, c)).canvas)).toContain('layer:resize');
});

test('copying needs another photo', async ({ page }) => {
  await start(page);
  await openImage(page, photo('a.png'));
  await addLayer(page, 'layer:resize');
  expect(
    await refused(page, 'copy_to_all_photos', { photoId: null }),
  ).toContain('Only one photo is open');
});

test('steps that combine photos stay with their own photo', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, photo('a.png'));
  const b = await openImage(page, photo('b.png'));
  await addLayer(
    page,
    'layer:collage',
    { layout: 'join-row', gap: 0, padding: 0 },
    null,
    b,
  );
  await addLayer(page, 'layer:filter', { look: 'bw' }, null, b);
  await call(page, 'copy_to_all_photos', { photoId: b });
  const copied = textOf(await photoOf(page, a));
  expect(copied).toContain('layer:filter');
  expect(copied).not.toContain('layer:collage');
});
