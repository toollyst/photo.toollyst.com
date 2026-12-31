import type { Page } from '@playwright/test';

import { addLayer, call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
  ui,
} from '../fixtures';
import {
  clips,
  colorAt,
  dragBy,
  frames,
  goTo,
  marks,
  middleOf,
  openMotion,
  panel,
  playhead,
  poseBox,
  readGif,
  savedAs,
  timelineNow,
  trackNow,
  withPost,
} from './motion';

const isRed = (color: number[] | null) =>
  !!color && color[0] > 200 && color[1] < 120;
const undo = (page: Page) =>
  ui(page).dock.getByRole('button', { name: /^Undo/ }).click();

/** A layer's row, by its place from the top (the whole picture is the first). */
const row = (page: Page, index: number) => clips(page).nth(index);

test('a movement is seen on the photo before it is put on, and played', async ({
  page,
}) => {
  // One red box, 10–40 % across and 8–24 % down.
  const [id] = await withPost(page, 1);
  await openMotion(page);
  await row(page, 1).click();
  await panel(page).getByRole('button', { name: 'Add motion' }).click();
  const choices = page.getByRole('dialog', { name: 'Add motion' });
  await choices.getByRole('button', { name: 'Slowly larger' }).hover();
  // It plays with it, though the photo has none.
  await expect(
    panel(page).getByRole('button', { name: 'Pause' }),
  ).toBeVisible();
  expect((await timelineNow(page)).tracks).toEqual([]);

  await choices
    .getByRole('group', { name: 'Comes in' })
    .getByRole('button', { name: 'From the left' })
    .click();
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape');
  await expect(marks(page)).toHaveCount(2);
  expect(await trackNow(page, id)).toMatchObject({
    fadeIn: 0.6,
    keys: {
      x: [
        { t: 0, value: -0.12 },
        { t: 0.6, value: 0 },
      ],
    },
  });
  // At its start it is off to the left, and not there yet.
  await goTo(page, 0);
  await expect
    .poll(async () => isRed(await colorAt(page, 0.35, 0.15)))
    .toBe(false);
  await goTo(page, 1);
  await expect
    .poll(async () => isRed(await colorAt(page, 0.35, 0.15)))
    .toBe(true);

  await panel(page).getByRole('button', { name: 'Play' }).click();
  await expect
    .poll(async () =>
      Number(await playhead(page).getAttribute('aria-valuenow')),
    )
    .toBeGreaterThan(1.4);
  await panel(page).getByRole('button', { name: 'Pause' }).click();
  await undo(page);
  await expect(marks(page)).toHaveCount(0);
  expect((await timelineNow(page)).tracks).toEqual([]);
});

test('a clip is moved and cut by hand, each once undone', async ({ page }) => {
  const [first, second] = await withPost(page, 2);
  await openMotion(page);
  // The top layer's row is the first under the whole picture's.
  const bar = row(page, 1);
  const { box } = await middleOf(bar);
  const second1 = box.width / 5;
  await dragBy(
    page,
    { x: box.x + box.width - 3, y: box.y + 8 },
    { x: -second1 * 2 - 2, y: 0 },
  );
  // Near the third second of the ruler, by the frame it is let go at.
  const cut = (await trackNow(page, second))?.end ?? 0;
  expect(cut).toBeGreaterThan(2.9);
  expect(cut).toBeLessThan(3.05);
  await dragBy(
    page,
    { x: box.x + second1, y: box.y + 14 },
    { x: second1, y: 0 },
  );
  const moved = await trackNow(page, second);
  expect(moved?.start).toBeCloseTo(1, 1);
  expect((moved?.end ?? 0) - (moved?.start ?? 0)).toBeCloseTo(cut, 2);

  // The other one's end goes to where this one starts, held to it.
  const under = await middleOf(row(page, 2));
  await dragBy(
    page,
    { x: under.box.x + under.box.width - 3, y: under.box.y + 8 },
    { x: -second1 * (5 - (moved?.start ?? 0)) + 3, y: 0 },
  );
  expect((await trackNow(page, first))?.end).toBe(moved?.start);

  await undo(page);
  expect((await trackNow(page, first))?.end ?? null).toBeNull();
  await undo(page);
  expect((await trackNow(page, second))?.start ?? 0).toBe(0);
  await undo(page);
  expect((await timelineNow(page)).tracks).toEqual([]);
});

test('what is moved on the photo is a keyframe of that moment', async ({
  page,
}) => {
  const [id] = await withPost(page, 1);
  const before = await call(page, 'get_photo', { photoId: null, detail: id });
  await openMotion(page);
  await row(page, 1).click();
  await goTo(page, 1);
  const start = await middleOf(poseBox(page));
  await dragBy(page, start, { x: 40, y: 0 });
  await goTo(page, 3);
  await dragBy(page, await middleOf(poseBox(page)), { x: 0, y: 80 });
  const track = await trackNow(page, id);
  expect(track?.keys?.x).toHaveLength(2);
  expect(track?.keys?.y?.map(({ t }) => t)).toEqual([1, 3]);
  expect(track?.keys?.y?.[0].value).toBe(0);
  expect(track?.keys?.y?.[1].value).toBeGreaterThan(0.15);
  await expect(page.locator('[data-motion-way]')).toHaveCount(1);
  // The layer itself is where it was.
  const after = await call(page, 'get_photo', { photoId: null, detail: id });
  expect(after.steps ?? after.step).toEqual(before.steps ?? before.step);

  // By a corner it is larger, by the knob it turns, at this moment.
  const { box } = await middleOf(poseBox(page));
  await dragBy(
    page,
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.width / 2, y: box.height / 2 },
  );
  expect((await trackNow(page, id))?.keys?.scale?.[0].value).toBeGreaterThan(
    150,
  );
  const knob = await middleOf(page.locator('[data-pose-turn]'));
  await dragBy(page, knob, { x: 300, y: 200 });
  expect((await trackNow(page, id))?.keys?.rotation?.[0].value).toBeGreaterThan(
    45,
  );

  // The first moment's keys: gone on from at once, then taken away.
  await marks(page).first().click();
  await expect(playhead(page)).toHaveAttribute('aria-valuenow', '1');
  await panel(page)
    .getByRole('combobox', { name: 'How it goes on to the next' })
    .selectOption({ label: 'At once' });
  expect((await trackNow(page, id))?.keys?.x?.[0].ease).toBe('hold');
  await marks(page).first().focus();
  await page.keyboard.press('Delete');
  await expect(marks(page)).toHaveCount(1);
  expect((await trackNow(page, id))?.keys?.x).toHaveLength(1);
  await expect(ui(page).layerRows).not.toHaveCount(0);
});

test('the whole picture is gone nearer, and what is on it still moved right', async ({
  page,
}) => {
  const [id] = await withPost(page, 1);
  await openMotion(page);
  await row(page, 0).click();
  await panel(page).getByRole('button', { name: 'At this moment' }).click();
  const values = page.getByRole('dialog', { name: 'At this moment' });
  const size = values.getByRole('spinbutton', { name: 'Size' });
  await size.fill('130');
  await size.press('Enter');
  await page.keyboard.press('Escape');
  expect((await trackNow(page, 'view'))?.keys?.scale).toMatchObject([
    { t: 0, value: 130 },
  ]);
  // Nearer its middle, the box is further from it.
  await expect
    .poll(async () => isRed(await colorAt(page, 0.02, 0.1)))
    .toBe(true);
  await row(page, 1).click();
  // Dragged 52 px on the screen, it goes 40 on the picture.
  const { width } = (await ui(page).stage.boundingBox()) ?? { width: 0 };
  await dragBy(page, await middleOf(poseBox(page)), { x: 52, y: 0 });
  expect((await trackNow(page, id))?.keys?.x?.[0].value).toBeCloseTo(
    40 / width,
    3,
  );
});

test('clips beside each other go into one another, and fade through a color', async ({
  page,
}) => {
  const [first, second] = await withPost(page, 2);
  await call(page, 'timeline', {
    photoId: null,
    action: 'track',
    id: first,
    track: {
      start: null,
      end: 2,
      fadeIn: null,
      fadeOut: null,
      fadeInColor: null,
      fadeOutColor: null,
      keys: null,
      clear: null,
      remove: null,
    },
    key: null,
    motion: null,
    moves: null,
    transition: null,
    amount: null,
    settings: null,
  });
  await openMotion(page);
  await row(page, 1).click();
  await panel(page).getByRole('button', { name: 'Transition' }).click();
  const choices = page.getByRole('dialog', { name: 'Transition' });
  const starts = choices.getByRole('group', { name: 'At its start' });
  // Nothing ends where it starts yet.
  await expect(
    starts.getByRole('button', { name: 'Into the clip beside it' }),
  ).toBeDisabled();
  await starts.getByRole('button', { name: 'Through white' }).click();
  expect(await trackNow(page, second)).toMatchObject({
    fadeIn: 0.5,
    fadeInColor: '#ffffff',
  });
  await page.keyboard.press('Escape');
  // Its start pulled to where the other ends.
  const { box } = await middleOf(row(page, 1));
  await dragBy(
    page,
    { x: box.x + 3, y: box.y + 14 },
    { x: (box.width / 5) * 2, y: 0 },
  );
  expect((await trackNow(page, second))?.start).toBe(2);
  await panel(page).getByRole('button', { name: 'Transition' }).click();
  await starts.getByRole('button', { name: 'Into the clip beside it' }).click();
  expect((await trackNow(page, second))?.start).toBeCloseTo(1.75);
  expect((await trackNow(page, first))?.end).toBeCloseTo(2.25);
});

test('it is played and saved with an adjustment over what moves', async ({
  page,
}) => {
  const [id] = await withPost(page, 1);
  await addLayer(page, 'layer:adjust', { saturation: -100 });
  await openMotion(page);
  await panel(page).getByRole('button', { name: 'Timeline settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Timeline settings' });
  const length = settings.getByRole('spinbutton', { name: 'How long it is' });
  await length.fill('0.5');
  await length.press('Enter');
  await settings
    .getByRole('combobox', { name: 'Frames a second' })
    .selectOption('12');
  await page.keyboard.press('Escape');
  await call(page, 'select', { photoId: null, id, same: null });
  await panel(page).getByRole('button', { name: 'Add motion' }).click();
  await page
    .getByRole('dialog', { name: 'Add motion' })
    .getByRole('button', { name: 'Drift down' })
    .click();
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape');
  // Each moment is drawn whole, so it is without color here too.
  await expect
    .poll(async () => {
      const color = await colorAt(page, 0.25, 0.16);
      return !!color && Math.max(...color) - Math.min(...color) < 12;
    })
    .toBe(true);
  await panel(page).getByRole('button', { name: 'Play' }).click();
  await expect
    .poll(async () =>
      Number(await playhead(page).getAttribute('aria-valuenow')),
    )
    .toBeGreaterThan(0);
  await panel(page).getByRole('button', { name: 'Pause' }).click();
  const { name, file } = await savedAs(page, /^MP4/);
  expect(name).toMatch(/\.mp4$/);
  expect(file.subarray(4, 8).toString()).toBe('ftyp');
});

test('a GIF of twelve frames is made by the screen alone', async ({ page }) => {
  const [id] = await withPost(page, 1);
  await openMotion(page);
  await panel(page)
    .getByRole('button', { name: 'Frames', exact: true })
    .click();
  await panel(page).getByRole('button', { name: 'Add a frame' }).click();
  await expect(frames(page)).toHaveCount(2);
  // In the second it is moved down; the first and the layer stay.
  await call(page, 'select', { photoId: null, id, same: null });
  const { height } = (await ui(page).stage.boundingBox()) ?? { height: 0 };
  await dragBy(page, await middleOf(poseBox(page)), {
    x: 0,
    y: height * 0.55,
  });
  await expect
    .poll(async () => isRed(await colorAt(page, 0.25, 0.71)))
    .toBe(true);
  await frames(page).first().click();
  await expect
    .poll(async () => isRed(await colorAt(page, 0.25, 0.16)))
    .toBe(true);
  await panel(page).getByRole('button', { name: 'Fill between' }).click();
  const fill = page.getByRole('dialog', { name: 'Fill between' });
  const many = fill.getByRole('spinbutton', {
    name: 'How many frames between',
  });
  await many.fill('10');
  await many.press('Enter');
  await fill.getByRole('button', { name: 'Fill in' }).click();
  await page.keyboard.press('Escape');
  await expect(frames(page)).toHaveCount(12);

  // All of them a tenth of a second.
  await frames(page).first().click();
  await frames(page)
    .last()
    .click({ modifiers: ['Shift'] });
  const shows = panel(page).getByRole('spinbutton', {
    name: 'Seconds frame 1 shows',
  });
  await shows.fill('0.1');
  await shows.press('Enter');
  await frames(page).nth(11).click();
  await panel(page).getByRole('button', { name: 'Hide in this frame' }).click();
  await expectNoHorizontalOverflow(page);
  const { name, file } = await savedAs(page, /^GIF/);
  expect(name).toMatch(/\.gif$/);
  const made = await readGif(page, file, [
    [0.25, 0.16],
    [0.25, 0.65],
  ]);
  expect(made).toHaveLength(12);
  expect(made.map(({ ms }) => ms)).toEqual(Array(12).fill(100));
  expect(made.map(({ colors: [top] }) => isRed(top))).toEqual([
    true,
    true,
    ...Array(10).fill(false),
  ]);
  expect(made.map(({ colors: [, low] }) => isRed(low)).lastIndexOf(true)).toBe(
    10,
  );
});

test('frames are put in another order, and taken away', async ({ page }) => {
  const [id] = await withPost(page, 1);
  await openMotion(page);
  await panel(page)
    .getByRole('button', { name: 'Frames', exact: true })
    .click();
  const add = panel(page).getByRole('button', { name: 'Add a frame' });
  await add.click();
  await add.click();
  await expect(frames(page)).toHaveCount(3);
  await call(page, 'select', { photoId: null, id, same: null });
  await panel(page).getByRole('button', { name: 'Hide in this frame' }).click();
  await expect
    .poll(async () => isRed(await colorAt(page, 0.25, 0.16)))
    .toBe(false);
  // The third one dragged before the first.
  const last = await middleOf(frames(page).nth(2));
  const first = await middleOf(frames(page).first());
  await dragBy(page, last, { x: first.box.x - 4 - last.x, y: 0 });
  await expect(frames(page).first()).toHaveAttribute('aria-current', 'true');
  await expect
    .poll(async () => isRed(await colorAt(page, 0.25, 0.16)))
    .toBe(false);
  await page.keyboard.press('Tab');
  await frames(page).first().focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(frames(page).nth(1)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Delete');
  await expect(frames(page)).toHaveCount(2);
  for (const each of [0, 1]) {
    await frames(page).nth(each).click();
    await expect
      .poll(async () => isRed(await colorAt(page, 0.25, 0.16)))
      .toBe(true);
  }
});

test('all of it by the keys, and a tool takes the photo back', async ({
  page,
}) => {
  const [id] = await withPost(page, 1);
  await call(page, 'rename_photo', { photoId: null, name: LONG_NAME });
  await page.keyboard.press('Alt+t');
  await expect(panel(page)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the timeline');
  await row(page, 1).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  expect((await trackNow(page, id))?.start ?? 0).toBeCloseTo(0, 1);
  await page.keyboard.press('Alt+ArrowLeft');
  expect((await trackNow(page, id))?.end).toBeCloseTo(5 - 1 / 30, 2);
  await page.keyboard.press('ArrowRight');
  expect((await trackNow(page, id))?.start).toBeCloseTo(1 / 30, 2);

  await goTo(page, 1);
  await expect(page.locator('canvas[data-moment]')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(
    panel(page).getByRole('button', { name: 'Pause' }),
  ).toBeVisible();
  await page.keyboard.press('Space');
  await expect(panel(page).getByRole('button', { name: 'Play' })).toBeVisible();

  // The text tool works on the photo itself; put away, the moment is back.
  await ui(page).dock.getByRole('button', { name: /^Text/ }).click();
  await expect(page.locator('canvas[data-moment]')).toHaveCount(0);
  await ui(page)
    .dock.getByRole('button', { name: /^Select/ })
    .click();
  await expect(page.locator('canvas[data-moment]')).toBeVisible();
  await page.keyboard.press('Alt+t');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator('canvas[data-moment]')).toHaveCount(0);
});
