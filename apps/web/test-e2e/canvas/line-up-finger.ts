import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { alignPart, placePart, shapes, shownOf } from './line-up';

/** Lining up, spacing and laying out with a finger: the things picked in the list, everything in reach and nothing cut. */
export function lineUpWithFinger(phone: boolean) {
  test('several are lined up, spaced and turned with a finger', async ({
    page,
  }) => {
    const ids = await shapes(page, [
      { x: 0.1, y: 0.1, width: 0.2, height: 0.1, rotation: 30 },
      { x: 0.45, y: 0.5, width: 0.1, height: 0.1 },
      { x: 0.7, y: 0.7, width: 0.1, height: 0.2 },
    ]);
    if (phone) {
      await ui(page).editor.getByRole('button', { name: 'Layers' }).tap();
      await expect(page.getByRole('dialog', { name: 'Layers' })).toBeVisible();
      await page.waitForTimeout(400);
    }
    await page.getByRole('button', { name: 'Pick several' }).tap();
    const rows = page.locator('[data-layer-list] [data-row]');
    await rows.nth(1).getByRole('button').first().tap();
    await rows.nth(2).getByRole('button').first().tap();
    if (phone) await page.keyboard.press('Escape');
    await openValues(page);
    const { column } = ui(page);
    const part = alignPart(page);
    await expect(part).toBeVisible();
    await expectFingerSized({
      left: part.getByRole('button', { name: 'Align left' }),
      one: part.getByRole('button', { name: 'One of them' }),
      even: part.getByRole('button', { name: 'Even out across' }),
      space: part.getByRole('textbox', { name: 'Space across' }),
      point: placePart(page).getByRole('radio', { name: 'Top left' }),
      wide: placePart(page).getByRole('textbox', { name: 'Width' }),
    });
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'what is lined up');
    await part.getByRole('button', { name: 'Align top' }).tap();
    const all = () => Promise.all(ids.map((id) => shownOf(page, id)));
    const [a, b, c] = await all();
    expect(b.top).toBeCloseTo(a.top, 2);
    expect(c.top).toBeCloseTo(a.top, 2);
    const space = part.getByRole('textbox', { name: 'Space across' });
    await space.tap();
    await space.fill('10');
    await space.press('Enter');
    const [d, e, f] = await all();
    expect(e.left - d.right).toBeCloseTo(10, 2);
    expect(f.left - e.right).toBeCloseTo(10, 2);

    await column.locator('[data-feature="transform-each"]').tap();
    await column.getByRole('button', { name: 'Flip horizontal' }).tap();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'each about itself');
    await column.getByRole('button', { name: 'Back' }).tap();
    await column.locator('[data-feature="arrange"]').tap();
    await column.getByRole('button', { name: 'Column', exact: true }).tap();
    await expectNoCutText(page, 'laid out');
    const [g, h, i] = await all();
    expect(h.top).toBeGreaterThan(g.bottom);
    expect(i.top).toBeGreaterThan(h.bottom);
  });
}
