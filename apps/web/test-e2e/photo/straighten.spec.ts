import { front } from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { numberOf, undoOnce } from '../color/develop';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  type Point,
  photos,
  start,
} from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { reopened } from '../engine/models/kept';
import { expect, expectNoCutText, pixelPng, test, ui } from '../fixtures';
import {
  fisheyeSea,
  type Sliders,
  scenePhoto,
} from '../retouch/building-photo';
import { openGroup, pickStep } from '../screens/column';
import {
  canvasOf,
  edgeContrast,
  lensOf,
  openOldUpright,
  pressWay,
  slidersOf,
} from './straighten';

/*
 * A photo's perspective straightened by a press (docs/build/items/S-27.md):
 * what is found is on the sliders, to be moved by hand; what isn't is said.
 */

const perspective = (page: Page) => openGroup(page, 'Perspective');

/** The sliders as the panel shows them. */
const shown = async (page: Page) => {
  const read = async (name: string) =>
    Number(await numberOf(page, name).inputValue());
  return {
    rotate: await read('Rotate'),
    vertical: await read('Vertical perspective'),
    horizontal: await read('Horizontal perspective'),
    upright: 'off',
  };
};

/** Within 0.2° of straight wherever they are looked at. */
function near(
  made: Awaited<ReturnType<typeof slidersOf>>,
  [rotate, vertical, horizontal]: Sliders,
) {
  expect(Math.abs(made.rotate - rotate)).toBeLessThan(0.1);
  expect(Math.abs(made.vertical - vertical)).toBeLessThan(0.6);
  expect(Math.abs(made.horizontal - horizontal)).toBeLessThan(0.6);
  expect(made.upright).toBe('off');
}

/** The front, its left half and its right half each leaning its own way. */
const street = () =>
  scenePhoto(
    (x, y) => (x < 0 ? front(x, y) : front(x - Math.tan(Math.PI / 20) * y, y)),
    [0, 0, 0],
    'street.png',
  );

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('Auto is one undo, on sliders that move on, and the same again, the next day too', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    await openFromDisk(page, scenePhoto(front, [1.5, 14, 10]));
    const group = await perspective(page);
    const said = await pressWay(group, 'Auto');
    await expect(said).toHaveText('The photo is straightened.');
    const made = await slidersOf(page);
    expect(Math.abs(made.vertical)).toBeGreaterThan(5);
    expect(await shown(page)).toEqual(made);
    // Every digit of them, in the narrowest column too.
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await group
          .getByRole('spinbutton')
          .evaluateAll((boxes) =>
            boxes
              .filter((box) => box.scrollWidth > box.clientWidth)
              .map((box) => (box as HTMLInputElement).value),
          ),
      ).toEqual([]);
    }
    await numberOf(page, 'Vertical perspective').fill('10');
    await expect.poll(async () => (await slidersOf(page)).vertical).toBe(10);
    // Before it was moved by hand, then before it was pressed.
    await undoOnce(page);
    await expect.poll(() => slidersOf(page)).toEqual(made);
    await undoOnce(page);
    await expect.poll(() => canvasOf(page)).toEqual([]);

    await pressWay(group, 'Auto');
    expect(await slidersOf(page)).toEqual(made);
    await expect(await pressWay(group, 'Auto')).toHaveText(
      'The photo is straight already.',
    );
    // It is kept once it rests.
    await page.waitForTimeout(1500);
    await reopened(page);
    await expect(await pressWay(await perspective(page), 'Auto')).toHaveText(
      'The photo is straight already.',
    );
    expect(await slidersOf(page)).toEqual(made);
  });
});

test('Upright after Full lets go of what lay level, and rights what was leaned by hand', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const by: Sliders = [1.5, 14, 10];
  await start(page);
  await openImage(page, scenePhoto(front, by));
  const group = await perspective(page);
  await pressWay(group, 'Full');
  near(await slidersOf(page), by);
  // What gathers was found once, for every button: none looks for it again.
  const started: string[] = [];
  page.on('worker', (worker) => started.push(worker.url()));
  await pressWay(group, 'Upright');
  const upright = await slidersOf(page);
  expect(upright.horizontal).toBe(0);
  expect(upright.vertical).toBeGreaterThan(5);
  // Pressed again there is nothing to do, and each press was one undo.
  await expect(await pressWay(group, 'Upright')).toHaveText(
    'The photo is straight already.',
  );
  await undoOnce(page);
  await expect
    .poll(async () => (await slidersOf(page)).horizontal)
    .toBeGreaterThan(9);

  await numberOf(page, 'Vertical perspective').fill('40');
  await expect.poll(async () => (await slidersOf(page)).vertical).toBe(40);
  await pressWay(group, 'Upright');
  expect(await slidersOf(page)).toEqual(upright);
  expect(started).toEqual([]);
});

test('what is not found, and what is left, is each said in its own words', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await start(page);
  /** Presses a button on a photo; what is said of it, and what is written. */
  const say = async (
    photo: ReturnType<typeof street>,
    way: string,
    prepare?: () => Promise<unknown>,
  ) => {
    await openImage(page, photo);
    await prepare?.();
    await pickStep(page, 'source');
    const before = await canvasOf(page);
    const said = await pressWay(await perspective(page), way);
    await expect(said).toBeInViewport();
    const sliders = await slidersOf(page);
    const same =
      JSON.stringify(await canvasOf(page)) === JSON.stringify(before);
    return { said: String(await said.textContent()), sliders, same };
  };
  const all = [
    // Nothing to go by: both ways on are said.
    await say(fisheyeSea().file, 'Auto'),
    await say(street(), 'Full'),
    await say(scenePhoto(front, [1, 20, 0]), 'Upright', () =>
      addLayer(page, 'layer:framing', {}),
    ),
    await say(scenePhoto(front, [0, 0, 0]), 'Auto'),
    await say(scenePhoto(front, [1, 36, 30]), 'Auto'),
    await say(scenePhoto(front, [-1, 85, 8]), 'Auto'),
  ];
  expect(new Set(all.map(({ said }) => said)).size).toBe(6);
  expect(all.map(({ same }) => same)).toEqual([
    true,
    true,
    true,
    true,
    false,
    false,
  ]);
  const [none, apart, moved, straight, uprights, part] = all;
  expect(none.said).toContain('Draw lines along its walls');
  expect(none.said).toContain('Auto level');
  expect(apart.said).toContain('can’t stand all of its walls up');
  expect(moved.said).toContain('after the lens');
  expect(straight.said).toContain('straight already');
  expect(uprights.said).toContain('Only its walls');
  expect(uprights.sliders.horizontal).toBe(0);
  expect(part.said).toContain('only part of the way');
  expect(part.sliders.vertical).toBeLessThan(80);
});

test('another press drops the one before it, and what is found for a closed photo goes nowhere', async ({
  page,
}) => {
  await start(page);
  await openImage(page, scenePhoto(front, [1.5, 14, 10]));
  const group = await perspective(page);
  const full = group.getByRole('button', { name: 'Full', exact: true });
  await full.click();
  await expect(full).toHaveAttribute('aria-busy', 'true');
  await pressWay(group, 'Upright');
  expect((await slidersOf(page)).horizontal).toBe(0);
  await undoOnce(page);
  await expect.poll(() => canvasOf(page)).toEqual([]);
  // By the keyboard alone, on one that wasn't looked at yet.
  await call(page, 'close_photo', { photoId: null });
  await openImage(page, scenePhoto(front, [1.5, 14, 10], 'again.png'));
  await perspective(page);
  await full.focus();
  await page.keyboard.press('Enter');
  await expect(full).toHaveAttribute('aria-busy', 'true');
  await call(page, 'close_photo', { photoId: null });
  await expect.poll(() => photos(page)).toEqual([]);
});

test('a Lens correction’s own row has all five, its Horizon only turning it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const by: Sliders = [2, 14, 10];
  await start(page);
  await openImage(page, scenePhoto(front, by));
  await addLayer(page, 'layer:lens-correction', { vignette: 5 });
  const { layerRows, column } = ui(page);
  await layerRows.filter({ hasText: 'Lens correction' }).first().click();
  for (const name of ['Auto', 'Horizon', 'Upright', 'Full', 'Draw lines']) {
    await expect(
      column.getByRole('button', { name, exact: true }),
    ).toBeVisible();
  }
  await expectNoCutText(page, 'a lens correction');
  // The three are asked for one after another: each writes them all anew.
  await pressWay(column, 'Full');
  near(await slidersOf(page), by);
  await pressWay(column, 'Upright');
  expect((await slidersOf(page)).horizontal).toBe(0);
  await pressWay(column, 'Auto');
  near(await slidersOf(page), by);
  // Leaned by hand, its horizon is level by its turn alone.
  const lens = await lensOf(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: lens?.stepId,
    values: null,
    props: { 'layer.rotate': 9 },
  });
  await pressWay(column, 'Horizon');
  near(await slidersOf(page), by);
  expect((await lensOf(page))?.values).toMatchObject({ vignette: 5 });

  await call(page, 'layer', {
    photoId: null,
    id: lens?.stepId,
    action: 'lock',
    name: null,
    with: null,
  });
  const before = await canvasOf(page);
  await expect(await pressWay(column, 'Full')).toContainText(
    'Hidden or locked: Lens correction',
  );
  expect(await canvasOf(page)).toEqual(before);
});

test('an Upright of before says so, is turned off, or made sliders of', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await start(page);
  // It stands, and the stripes askew on its street are no floor of it.
  const photo = scenePhoto(
    (x, y) =>
      y > 0.42 && Math.abs(((x - y * 1.5) * 10) % 1) < 0.1 ? 30 : front(x, y),
    [0, 0, 0],
  );
  const { layerRows, column } = ui(page);
  const places = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((x) =>
    [0.1, 0.35, 0.6, 0.85].map((y): Point => [x, y]),
  );
  await openImage(page, photo);
  const was = await colorsAt(page, places);
  for (const press of ['Turn off', 'Full']) {
    await openOldUpright(page, photo, 'full');
    // Measured by the stripes too, it is leaned.
    expect(await colorsAt(page, places)).not.toEqual(was);
    await layerRows.filter({ hasText: 'Lens correction' }).first().click();
    const old = column.getByText(/^Straightened the way it was before/);
    await expect(old).toBeVisible();
    if (press === 'Full') {
      await expect(await pressWay(column, press)).toHaveText(
        'The photo is straightened.',
      );
    } else await column.getByRole('button', { name: press }).click();
    await expect(old).toHaveCount(0);
    expect(await slidersOf(page)).toEqual({
      rotate: 0,
      vertical: 0,
      horizontal: 0,
      upright: 'off',
    });
    expect(await colorsAt(page, places)).toEqual(was);
    await undoOnce(page);
    await expect(old).toBeVisible();
  }
});

test('Draw lines shows it is in hand, light and dark, on a perspective and on a wide angle', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'plain.png',
    mimeType: 'image/png',
    buffer: pixelPng(600, 400, () => [120, 130, 140]),
  });
  await addLayer(page, 'layer:wide-angle', { focal: 15 });
  const { layerRows, column } = ui(page);
  for (const where of ['perspective', 'wide angle']) {
    if (where === 'perspective') {
      await pickStep(page, 'source');
      await perspective(page);
    } else {
      await layerRows
        .filter({ hasText: /wide angle/i })
        .first()
        .click();
    }
    const button = column.getByRole('button', {
      name: 'Draw lines',
      exact: true,
    });
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await page.mouse.move(2, 2);
      const rest = await edgeContrast(page, button);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await page.mouse.move(2, 2);
      await expect
        .poll(() => edgeContrast(page, button), `${where}, ${theme}`)
        .toBeGreaterThan(3);
      expect(rest).toBeLessThan(2);
      await button.click();
    }
  }
});
