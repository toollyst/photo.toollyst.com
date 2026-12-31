import { expect, test, ui } from '../fixtures';
import {
  drawn,
  openWall,
  retouched,
  setLine,
  stroke,
  WALL,
} from '../retouch/retouch';
import { chip, keepShown, liveLook, shownApart, takeBrush } from './brush';

/* Strokes painted again across an axis, and one that mixes what is there (docs/build/items/S-74.md). */

const pickSymmetry = async (
  page: Parameters<typeof takeBrush>[0],
  name: string,
) => {
  await ui(page).column.getByRole('combobox', { name: 'Symmetry' }).click();
  await page.getByRole('option', { name, exact: true }).click();
};

const KINDS = [
  ['Left and right', 'vertical'],
  ['Top and bottom', 'horizontal'],
  ['All four corners', 'dual'],
  ['Across a diagonal', 'diagonal'],
  ['Across a wave', 'wavy'],
  ['Across a circle', 'circle'],
  ['Across a spiral', 'spiral'],
  ['Between two lines', 'parallel'],
  ['Round a point', 'radial'],
  ['Mandala', 'mandala'],
] as const;

test('ten symmetries, each painted under the hand as the photo has it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openWall(page);
  await takeBrush(page);
  await setLine(page, 'Brush size', 24);
  await setLine(page, 'Steady hand', 0);
  await page.addStyleTag({
    content:
      '[data-brush-ring],[data-symmetry],[data-symmetry-middle],[data-symmetry-turn]{visibility:hidden}',
  });
  const all = [10, 10, 890, 590] as const;
  for (const [name, kind] of KINDS) {
    await pickSymmetry(page, name);
    await expect(page.locator('[data-symmetry]')).toHaveAttribute(
      'data-symmetry',
      kind,
    );
    // Where a copy goes is on the photo.
    if (['wavy', 'circle', 'spiral', 'parallel'].includes(kind)) {
      const size = ui(page).column.getByRole('spinbutton', {
        name: 'Size',
        exact: true,
      });
      await size.fill('25');
      await size.press('Enter');
      await size.blur();
    }
    await page.mouse.move(2, 2);
    await keepShown(page, 'before', WALL, all);
    await stroke(
      page,
      WALL,
      [
        [380, 160],
        [420, 240],
      ],
      { hold: true, steps: 8 },
    );
    expect(await liveLook(page)).toBe('paint');
    await page.waitForTimeout(200);
    await keepShown(page, 'live', WALL, all);
    await page.mouse.up();
    await page.mouse.move(2, 2);
    await drawn(page);
    await keepShown(page, 'after', WALL, all);
    const painted = await shownApart(page, 'before', 'after');
    const live = await shownApart(page, 'live', 'after');
    // Two strokes at the least: one alone is 0.4 % of it.
    expect(painted.many, name).toBeGreaterThan(0.0065);
    expect(live.many, `${name} ${JSON.stringify(live)}`).toBeLessThan(
      painted.many / 8,
    );
    const strokes = (await retouched(page))[0].strokes;
    expect(strokes.at(-1)).toMatchObject({ symmetry: { kind } });
    await page.keyboard.press('ControlOrMeta+z');
    await drawn(page);
  }
});

test('its axis is dragged and turned on the photo, and by the keys', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await pickSymmetry(page, 'Left and right');
  const middle = page.locator('[data-symmetry-middle]');
  const at = async () => {
    const box = await middle.boundingBox();
    if (!box) throw new Error('no handle');
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const [x, y] = await at();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y + 40, { steps: 6 });
  await page.mouse.up();
  const [x1, y1] = await at();
  expect([Math.round(x1 - x), Math.round(y1 - y)]).toEqual([-60, 40]);
  // Near the middle it goes there; nothing was painted by any of it.
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x + 3, y - 3, { steps: 6 });
  await page.mouse.up();
  const [x2, y2] = await at();
  expect(Math.hypot(x2 - x, y2 - y)).toBeLessThan(0.6);
  expect(await retouched(page)).toHaveLength(0);

  const turn = page.locator('[data-symmetry-turn]');
  await turn.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(
    ui(page).column.getByRole('spinbutton', { name: 'Angle' }),
  ).toHaveValue('9');
  await page.screenshot({ path: 'test-results/brush-symmetry.png' });
  await chip(page, 'Back to the middle, not turned').click();
  await expect(
    ui(page).column.getByRole('spinbutton', { name: 'Angle' }),
  ).toHaveValue('0');
});

test('a mixing brush drags the photo’s colors along, under the hand too', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  const { column } = ui(page);
  await column.locator('[data-brush-in-hand]').click();
  await column.locator('[data-brush="ours:smudge"]').click();
  await chip(page, 'Back to the brush').click();
  await setLine(page, 'Brush size', 80);
  await setLine(page, 'Steady hand', 0);
  await page.addStyleTag({
    content: '[data-brush-ring]{visibility:hidden}',
  });
  const box = [100, 150, 800, 450] as const;
  await keepShown(page, 'before', WALL, box);
  await stroke(
    page,
    WALL,
    [
      [200, 300],
      [700, 300],
    ],
    { hold: true, steps: 30 },
  );
  expect(await liveLook(page)).toBe('paint');
  await page.waitForTimeout(300);
  await keepShown(page, 'live', WALL, box);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await drawn(page);
  await keepShown(page, 'after', WALL, box);
  const painted = await shownApart(page, 'before', 'after');
  const live = await shownApart(page, 'live', 'after');
  expect(painted.mean).toBeGreaterThan(0.4);
  // Mixed on the screen's pixels and on the photo's: as good as the same.
  expect(live.mean, JSON.stringify(live)).toBeLessThan(painted.mean / 4);
});
