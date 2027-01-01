import { panelOf } from '../color/develop';
import { stepsOf, valuesOf } from '../engine/develop';
import { standInDownloads } from '../files/found-downloads';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  notBusy,
  openWithPicker,
  pixelPng,
  stubDeblurModel,
  test,
} from '../fixtures';
import { openGroup } from '../screens/column';

/*
 * Shake reduction by hand (docs/build/items/N-30.md), on a screen of any
 * size: its switch, the model got where it isn't here, how far the photo
 * is smeared, and off again.
 */

const TOOL = 'layer:deblur';

const smeared = () => ({
  name: 'smeared.png',
  mimeType: 'image/png',
  buffer: pixelPng(900, 600, (x) => {
    const light = Math.round(
      60 + 140 * Math.min(1, Math.max(0, (x - 442) / 16)),
    );
    return [light, light, light];
  }),
});

export function shakeByHand() {
  test('a shaken photo is made sharp by a switch, its model got first', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await stubDeblurModel(page, { kept: false });
    const { come } = await standInDownloads(page, ['deblur']);
    await page.goto('/');
    await openWithPicker(page, [smeared()]);
    await openGroup(page, 'Shake');
    const column = panelOf(page);
    const group = column.getByRole('region', { name: 'Shake', exact: true });
    const on = group.getByRole('switch', { name: 'Shake reduction' });
    await on.click();
    const card = group.locator('[data-models-card]');
    await card.scrollIntoViewIfNeeded();
    await expect(card).toContainText(/MB/);
    expect(await stepsOf(page)).toEqual([]);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await card.getByRole('button', { name: 'Download' }).click();
    await come(1);
    await expect
      .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId), {
        timeout: 20_000,
      })
      .toEqual([TOOL]);
    await notBusy(page, { timeout: 30_000 });
    await expect(on).toBeChecked();

    const large = group
      .getByRole('group', { name: 'How far it is smeared' })
      .getByRole('button', { name: 'Large' });
    await large.scrollIntoViewIfNeeded();
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
    await large.click();
    await expect
      .poll(() => valuesOf(page, TOOL))
      .toMatchObject({ shake: 'large' });
    await notBusy(page, { timeout: 30_000 });

    // Off and on again, it is set as it was.
    await on.click();
    await expect(on).not.toBeChecked();
    await on.click();
    await expect
      .poll(() => valuesOf(page, TOOL))
      .toMatchObject({ shake: 'large' });
  });
}
