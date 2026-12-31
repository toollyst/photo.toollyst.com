import { hdrPhoto } from '../engine/files/hdr-photo';
import { expect, openWithPicker, test } from '../fixtures';
import { expectSdrWhite, litPicture, toggleOf } from './hdr-view';

/*
 * An HDR photo on every other screen (E-09). Its own file: a browser's
 * screen can show light past white or not from its start (`hdr-view.spec.ts`).
 */

test('on a screen that can’t show light past white, an HDR photo is its SDR picture and there is no toggle', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await hdrPhoto(page)]);
  await expectSdrWhite(page);
  await expect(toggleOf(page)).toHaveCount(0);
  await expect(litPicture(page)).toHaveCount(0);
});
