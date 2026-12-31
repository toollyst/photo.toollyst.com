import type { Page } from '@playwright/test';

import { expect, test, ui } from '../fixtures';
import {
  listed,
  openWith,
  pickedRows,
  pressRow,
  rowOf,
} from './layer-list-drags';

/** The layers' list with a finger: by its grips, several at once, a name. `phone`: in its sheet. */
export function withFinger(phone: boolean) {
  const open = async (page: Page) => {
    if (phone) {
      await ui(page).editor.getByRole('button', { name: 'Layers' }).tap();
      await expect(page.getByRole('dialog', { name: 'Layers' })).toBeVisible();
      await page.waitForTimeout(400);
    }
  };

  /** A finger on a row's grip to another row, held there. */
  const drag = async (page: Page, name: string, to: string, at: number) => {
    const grip = await rowOf(page, name).locator('[data-grip]').boundingBox();
    const target = await rowOf(page, to).boundingBox();
    if (!grip || !target) throw new Error('no grip');
    const client = await page.context().newCDPSession(page);
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const send = (type: string, points: { x: number; y: number }[]) =>
      client.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: points,
      });
    await send('touchStart', [{ x, y }]);
    const end = target.y + target.height * at;
    for (let i = 1; i <= 8; i++) {
      await send('touchMove', [{ x, y: y + ((end - y) * i) / 8 }]);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(80);
    return () => send('touchEnd', []);
  };

  test('rows are dragged by their grips', async ({ page }) => {
    await openWith(page, ['A', 'B', 'C'], phone);
    await open(page);
    const drop = await drag(page, 'C', 'A', 0.9);
    await expect(page.locator('[data-drop-line]')).toHaveCount(1);
    await drop();
    await expect.poll(() => listed(page)).toEqual(['B', 'A', 'C', 'Photo']);
    if (phone) {
      await expect(page.getByRole('dialog', { name: 'Layers' })).toBeVisible();
    }
  });

  test('several are picked a tap each, and a name is typed', async ({
    page,
  }) => {
    await openWith(page, ['A', 'B', 'C'], phone);
    await open(page);
    await page.getByRole('button', { name: 'Pick several' }).tap();
    // With the one there is, the last made.
    await pressRow(page, 'A');
    expect(await pickedRows(page)).toEqual(['C', 'A']);
    await page
      .getByRole('toolbar', { name: 'Layers selected' })
      .getByRole('button', { name: 'Hide' })
      .tap();
    // In the narrow list beside a tablet's values, the line under it has the eye.
    await expect(
      phone
        ? rowOf(page, 'C').getByRole('button', { name: 'Show' })
        : rowOf(page, 'C').getByText('Hidden'),
    ).toHaveCount(1);
    await page.getByRole('button', { name: 'Pick several' }).tap();
    await pressRow(page, 'B');
    if (phone) {
      await page.getByRole('button', { name: 'Rename' }).tap();
    } else await rowOf(page, 'B').getByRole('button').first().dblclick();
    const field = page.locator('[data-layer-list]').getByRole('textbox');
    await field.fill('바다');
    await field.press('Enter');
    await expect.poll(() => listed(page)).toEqual(['C', '바다', 'A', 'Photo']);
  });
}
