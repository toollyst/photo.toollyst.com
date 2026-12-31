import { expect, test, ui } from '../fixtures';
import {
  drawn,
  mostApart,
  openWall,
  press,
  retouched,
  setLine,
  shownAt,
  stroke,
  WALL,
} from '../retouch/retouch';
import { selectArea } from '../selection/selection';
import { keepShown, liveLook, shownApart, takeBrush } from './brush';

/* The Brush kept inside what is selected (docs/build/items/S-74.md). */

test('paints only what is selected, under the hand too; and all of it once that is off', async ({
  page,
}) => {
  await openWall(page);
  // The middle ninth of the photo.
  await selectArea(page, { kind: 'rect', xy: [1 / 3, 1 / 3, 1 / 3, 1 / 3] });
  await takeBrush(page);
  await setLine(page, 'Brush size', 80);
  await setLine(page, 'Steady hand', 0);
  const inside = [450, 300] as [number, number];
  const outside = [200, 300] as [number, number];
  const before = await shownAt(page, WALL, [inside, outside]);
  await stroke(
    page,
    WALL,
    [
      [150, 300],
      [700, 300],
    ],
    { hold: true, steps: 20 },
  );
  expect(await liveLook(page)).toBe('paint');
  await page.addStyleTag({ content: '[data-brush-ring]{display:none}' });
  await keepShown(page, 'live', WALL, [100, 200, 760, 400]);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await drawn(page);
  await page.keyboard.press('Escape');
  const after = await shownAt(page, WALL, [inside, outside]);
  expect(Math.min(...after[0])).toBeGreaterThan(245);
  expect(mostApart([before[1]], [after[1]])).toBeLessThanOrEqual(1);
  const [{ strokes }] = await retouched(page);
  expect(strokes[0]).toMatchObject({ within: 'a selection' });

  // Outside it, it says why nothing is painted.
  await takeBrush(page);
  await press(page, WALL, [100, 100]);
  await expect(page.getByText('Nothing is painted')).toBeVisible();
  expect((await retouched(page))[0].strokes).toHaveLength(1);
  await ui(page).column.locator('[data-retouch-inside]').click();
  await press(page, WALL, [100, 100]);
  await drawn(page);
  expect((await retouched(page))[0].strokes).toHaveLength(2);
  await page.keyboard.press('ControlOrMeta+z');
  await drawn(page);
  await keepShown(page, 'after', WALL, [100, 200, 760, 400]);
  const apart = await shownApart(page, 'live', 'after');
  // The selection's own line moves between the two.
  expect(apart.many, JSON.stringify(apart)).toBeLessThan(0.02);
});
