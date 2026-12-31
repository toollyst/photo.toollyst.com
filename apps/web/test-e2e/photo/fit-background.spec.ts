import { call, colorsAt, output, type Point, undo } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { onPhoto } from '../screens/column';
import { FIT_NAMES, fitPart, fitsOn, openRoom, ROOMS } from './cut-out';

/*
 * A picture put on a photo made to belong there by hand
 * (docs/build/items/S-33.md): all at once by one press, then each on its
 * own, and its shadow by where it ends.
 */

const AT_ONCE = ['harmonize', 'match-grain', 'light-wrap'];

/** Inside the figure's body, and on the wall beside it. */
const patch = (x0: number, y0: number): Point[] =>
  Array.from({ length: 400 }, (_, i) => [
    x0 + ((i % 20) + 0.5) / 600,
    y0 + (Math.floor(i / 20) + 0.5) / 450,
  ]);

const meanOf = (colors: number[][]) =>
  [0, 1, 2].map(
    (c) => colors.reduce((sum, v) => sum + v[c], 0) / colors.length,
  );

/** How much a pixel differs from its neighbor, on the whole: what blur takes and grain gives. */
const rough = (colors: number[][]) =>
  colors.reduce(
    (sum, v, i) => sum + (i % 20 ? Math.abs(v[1] - colors[i - 1][1]) : 0),
    0,
  ) / colors.length;

test('one press makes it belong: its color and grain go to the room’s, and it stays sharp, in one undo', async ({
  page,
}) => {
  await openRoom(page);
  const part = await fitPart(page);
  await expect(part.getByRole('switch')).toHaveCount(FIT_NAMES.length);
  const BODY = patch(0.4, 0.68);
  const before = meanOf(await colorsAt(page, BODY));

  await part.getByRole('button', { name: 'All at once' }).click();
  expect(await fitsOn(page)).toEqual(AT_ONCE);
  for (const name of FIT_NAMES) {
    const isOn = !['Focus', 'Shadow on the ground'].includes(name);
    await expect(part.getByRole('switch', { name })).toBeChecked({
      checked: isOn,
    });
  }
  await expect(
    part.getByRole('button', { name: 'All at once' }),
  ).toHaveAttribute('aria-disabled', 'true');
  // Warmer and darker, as the evening is; it was blue.
  const after = meanOf(await colorsAt(page, BODY));
  expect(before[2]).toBeGreaterThan(before[0] + 30);
  expect(after[2] - after[0]).toBeLessThan(before[2] - before[0] - 30);

  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
  await undo(page);
  expect(await fitsOn(page)).toEqual([]);
  expect(meanOf(await colorsAt(page, BODY))).toEqual(before);
});

test('each is put on, set, and taken off alone, and is as it was set when it is put on again', async ({
  page,
}) => {
  await openRoom(page);
  const part = await fitPart(page);
  const BODY = patch(0.4, 0.68);
  const clean = rough(await colorsAt(page, BODY));

  const grain = part.getByRole('switch', { name: 'Grain' });
  await grain.click();
  await expect(grain).toBeChecked();
  const grainy = rough(await colorsAt(page, BODY));
  expect(grainy).toBeGreaterThan(clean + 2);

  const row = part.locator('[data-fit-kind="match-grain"]');
  const amount = row.getByRole('slider', { name: 'Amount' });
  await amount.focus();
  await page.keyboard.press('Home');
  await expect
    .poll(async () => rough(await colorsAt(page, BODY)))
    .toBeCloseTo(clean, 1);

  await grain.click();
  await expect(amount).toHaveCount(0);
  await grain.click();
  await expect(amount).toHaveValue('0');
  // No second one: it is the same layer.
  expect(await fitsOn(page)).toEqual(['match-grain']);

  // Out of focus as the room is.
  await part.getByRole('switch', { name: 'Focus' }).click();
  await expect
    .poll(async () => rough(await colorsAt(page, BODY)))
    .toBeLessThan(clean * 0.9);
  // Before the grain, whichever was put on first.
  expect(await fitsOn(page)).toEqual(['match-focus', 'match-grain']);
});

test('its shadow falls where its end is dragged to, one undo', async ({
  page,
}) => {
  await openRoom(page, ROOMS[4]);
  const part = await fitPart(page);
  const handle = ui(page).editor.getByRole('button', {
    name: 'Where the shadow ends',
  });
  await expect(handle).toHaveCount(0);
  await part.getByRole('switch', { name: 'Shadow on the ground' }).click();
  await expect(handle).toBeVisible();

  const shadow = async () =>
    (await steps(page)).find(({ toolId }) => toolId === 'layer:cast-shadow')
      ?.values as { angle?: number; length?: number };
  // To the right and a little away: along the floor.
  const from = await handle.boundingBox();
  if (!from) throw new Error('no handle');
  const to = await onPhoto(page, 0.8, 0.75);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  const now = await handle.boundingBox();
  if (!now) throw new Error('no handle');
  expect(Math.abs(now.x + now.width / 2 - to.x)).toBeLessThan(6);
  expect(Math.abs(now.y + now.height / 2 - to.y)).toBeLessThan(6);
  const { angle = 60, length = 60 } = await shadow();
  expect(angle).toBeGreaterThan(2);
  expect(angle).toBeLessThan(20);
  expect(length).toBeGreaterThan(80);

  // It is dark between the foot and there, and no longer where it fell first.
  const [between, beyond] = await colorsAt(page, [
    [0.58, 0.79],
    [0.95, 0.79],
  ]);
  expect(between[1]).toBeLessThan(beyond[1] - 12);
  await undo(page);
  expect(await shadow()).toMatchObject({});
  await expect.poll(async () => (await shadow())?.length ?? 60).toBe(60);

  // By keys as well.
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await shadow())?.angle ?? 60).not.toBe(60);
});

for (const room of ROOMS) {
  test(`${room.name}: fitted, with its shadow, it has no halo and no seam`, async ({
    page,
  }) => {
    await openRoom(page, room);
    const part = await fitPart(page);
    await part.getByRole('button', { name: 'All at once' }).click();
    await part.getByRole('switch', { name: 'Shadow on the ground' }).click();
    expect(await fitsOn(page)).toEqual([...AT_ONCE, 'cast-shadow']);
    await output(page);
    const { findings = [] } = (await call(
      page,
      'check',
      { photoId: null },
      'ask',
    )) as { findings?: { issue: string }[] };
    expect(
      findings.filter(({ issue }) => issue === 'halo' || issue === 'seam'),
    ).toEqual([]);
  });
}

test('a locked layer stays as it is, and only a picture has the part', async ({
  page,
}) => {
  const { layerId, stepId } = await openRoom(page);
  const part = await fitPart(page);
  await call(page, 'layer', {
    photoId: null,
    id: layerId,
    action: 'lock',
    with: null,
    name: null,
  });
  await part.getByRole('switch', { name: 'Grain' }).click();
  await part.getByRole('button', { name: 'All at once' }).click();
  expect(await fitsOn(page)).toEqual([]);

  await call(page, 'layer', {
    photoId: null,
    id: layerId,
    action: 'unlock',
    with: null,
    name: null,
  });
  const words = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: null,
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: words.stepId, same: null });
  await expect(part).toHaveCount(0);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await expect(part).toBeVisible();
});
