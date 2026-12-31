import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { openWith } from './layer-list-drags';

/** A layer's effects with a finger, in Korean too: put on, dragged on the photo, and nothing cut. `phone`: in the values' sheet. */
export function effectsWithFinger(phone: boolean) {
  test('a shadow is put on, opened and dragged on the photo', async ({
    page,
  }) => {
    await openWith(page, ['A'], phone);
    await openValues(page);
    const part = ui(page).column.getByRole('region', { name: 'Layer effects' });
    const add = part.getByRole('button', { name: 'Add an effect' });
    await add.tap();
    await page.getByRole('menuitem', { name: 'Drop shadow' }).tap();
    await expect(part.locator('[data-effect="styleShadow"]')).toBeVisible();
    await expectFingerSized({
      add,
      more: part.getByRole('button', { name: 'Effects menu' }),
      eye: part.getByRole('button', { name: 'Hide Drop shadow' }),
    });
    await part.getByRole('button', { name: 'More settings' }).tap();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'a shadow’s settings');
    const point = page.locator('[data-point]');
    const at = await point.boundingBox();
    if (!at) throw new Error('no point');
    const distance = part.getByRole('spinbutton', { name: 'Shadow distance' });
    const before = Number(await distance.inputValue());
    const client = await page.context().newCDPSession(page);
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    for (const [type, touchPoints] of [
      ['touchStart', [{ x, y }]],
      ['touchMove', [{ x: x + 20, y }]],
      ['touchMove', [{ x: x + 40, y }]],
      ['touchEnd', []],
    ] as const) {
      await client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: [...touchPoints],
      });
    }
    await expect
      .poll(async () => Number(await distance.inputValue()))
      .toBeGreaterThan(before + 5);
  });
}
