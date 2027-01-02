import { expect, test } from '../../fixtures';
import {
  elsewhere,
  offBehind,
  ROUND,
  shotOf,
  withThing,
} from '../../retouch/fill/other-shot';
import { selectArea, useSelection } from '../../selection/selection';
import {
  addLayer,
  call,
  exported,
  openImage,
  setValues,
  start,
} from '../agent';

/*
 * A hole filled from another open photo of the scene (`fill: 'photo'`),
 * as an agent asks for it (docs/build/items/N-30.md).
 */

const hole = { mask: 'rect', maskArea: ROUND, maskFeather: 0 };

test('the shot that fits is found among those open, lined up and lit as this one', async ({
  page,
}) => {
  await start(page);
  const there = await openImage(page, elsewhere('two.png'));
  const stranger = await openImage(page, shotOf('far.png', { seed: 70 }));
  const photoId = await openImage(page, withThing('one.png'));
  const { stepId } = (await addLayer(
    page,
    'layer:inpaint',
    { fill: 'photo', photos: [stranger, there], ...hole },
    null,
    photoId,
  )) as { stepId: string };
  expect(await offBehind(page, photoId)).toBeLessThan(3);
  /** Why it can't be drawn, once it was tried. */
  const problem = async () => {
    await exported(page, { photoId });
    const { failed } = await call(page, 'get_photo', { photoId, detail: null });
    return (failed as { error: string }[] | undefined)?.[0]?.error;
  };
  // None of the place: it says so, and what to do.
  await setValues(page, stepId, { photos: [stranger] });
  expect(await problem()).toMatch(/don’t show this place/);
  await setValues(page, stepId, { photos: [] });
  expect(await problem()).toMatch(/Pick another open photo/);
});

test('what is selected is erased by what another photo shows there', async ({
  page,
}) => {
  await start(page);
  const there = await openImage(page, elsewhere('two.png'));
  const photoId = await openImage(page, withThing('one.png'));
  await selectArea(page, {
    kind: 'rect',
    xy: [ROUND.x, ROUND.y, ROUND.width, ROUND.height],
  });
  await useSelection(page, { action: 'erase', by: 'photo', photos: [there] });
  expect(await offBehind(page, photoId)).toBeLessThan(3);
});
