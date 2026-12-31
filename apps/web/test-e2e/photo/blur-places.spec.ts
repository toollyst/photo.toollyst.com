import type { Page } from '@playwright/test';
import { detailAt } from '../engine/areas/looked';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { openValues, put } from '../screens/column';
import {
  blurred,
  centerOf,
  dragBy,
  dragTo,
  drawn,
  grip,
  held,
  middle,
  photoBox,
  squares,
  undo,
} from './blur';

/*
 * Where a blur is, dragged on the photo: a tilt-shift's band, an iris's
 * zone, the way of a motion, a spin's and a zoom's middle, a field's pins
 * and a path's lines (docs/build/items/S-16.md, criteria 1, 2 and 10).
 */

test.describe.configure({ timeout: 90_000 });

/** A share within half a percent: of the photo, or of its shorter side. */
const near = (value: number, to: number, within = 0.5) =>
  expect(Math.abs(value - to), `${value} for ${to}`).toBeLessThanOrEqual(
    within,
  );

/** The number the column shows for a value, its group opened. */
async function shownIn(page: Page, name: string, group?: string) {
  const column = await openValues(page);
  const field = column.getByRole('spinbutton', { name, exact: true });
  if (group && !(await field.isVisible())) {
    await column.getByRole('button', { name: new RegExp(`^${group}`) }).click();
  }
  return Number(await field.inputValue());
}

const PLACES = 'Center and sharp zone';

/** The photo closer, and off to a side. */
async function closer(page: Page) {
  const zoom = ui(page).editor.getByRole('toolbar', { name: 'Zoom' });
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  const at = await centerOf(ui(page).stage);
  await page.mouse.move(at.x, at.y);
  // Its lower grips clear of the dock.
  await page.mouse.wheel(50, 40);
  await settle(page);
}

for (const [shape, width, height] of [
  ['wide', 900, 600],
  ['upright', 600, 900],
] as const) {
  for (const view of ['whole', 'closer'] as const) {
    test(`a sharp band is moved, widened, softened and turned on a ${shape} photo, ${view}`, async ({
      page,
    }) => {
      const id = await blurred(page, squares(width, height), {
        method: 'tilt-shift',
        radius: 3,
      });
      if (view === 'closer') await closer(page);
      const box = await photoBox(page);
      const short = Math.min(box.width, box.height);
      const start = await held(page, id);

      await dragTo(page, middle(page), 0.42, 0.58);
      let now = await held(page, id);
      near(now.centerX, 42);
      near(now.centerY, 58);
      await expect
        .poll(() => shownIn(page, 'Center across', PLACES))
        .toBeCloseTo(now.centerX, 1);

      // Its lines, by their grips: straight down is across the band.
      await dragBy(page, grip(page, 'Sharp band: sharp to'), 0, 0.05 * short);
      now = await held(page, id);
      near(now.focus, start.focus + 5);
      await dragBy(
        page,
        grip(page, 'Sharp band: all blurred from'),
        0,
        -0.08 * short,
      );
      now = await held(page, id);
      near(now.fade, start.fade - 8);

      // Turned a right angle: from beside the middle to under it.
      const at = await centerOf(middle(page));
      const turn = grip(page, 'Sharp band: turn');
      const off = (await centerOf(turn)).x - at.x;
      await dragBy(page, turn, -off, off);
      now = await held(page, id);
      near(Math.abs(now.angle), 90, 2);

      // The photo is sharp in the band and blurred past it, across it now.
      await drawn(page);
      const reach = (now.focus + now.fade) / 100;
      const across = (by: number) =>
        [0.42 + (by * Math.min(width, height)) / width, 0.3] as const;
      const [inBand, past] = await detailAt(page, [
        across(0),
        across(reach + 0.06 > 0.55 ? -(reach + 0.02) : reach + 0.06),
      ]);
      expect(inBand).toBeGreaterThan(100);
      expect(past).toBeLessThan(20);

      // Each drag one undo.
      for (let i = 0; i < 4; i++) await undo(page);
      await expect
        .poll(async () => {
          const { centerX, centerY, focus, fade, angle } = await held(page, id);
          return [centerX, centerY, focus, fade, angle];
        })
        .toEqual([
          start.centerX,
          start.centerY,
          start.focus,
          start.fade,
          start.angle,
        ]);
    });
  }

  test(`an iris’s zone on a ${shape} photo`, async ({ page }) => {
    const id = await blurred(page, squares(width, height), {
      method: 'iris',
      radius: 3,
    });
    const box = await photoBox(page);
    const short = Math.min(box.width, box.height);
    const start = await held(page, id);
    /** Its radii, shares of the shorter side, as the picture is drawn with. */
    const radii = ({ focus, stretch }: Record<string, number>) => {
      const by = Math.sqrt(stretch / 100);
      return [focus * by, focus / by];
    };
    const [across, down] = radii(start);

    await dragTo(page, middle(page), 0.45, 0.55);
    await dragBy(page, grip(page, 'Sharp zone: sharp across'), 0.06 * short, 0);
    let now = await held(page, id);
    near(now.centerX, 45);
    near(now.centerY, 55);
    near(radii(now)[0], across + 6);
    near(radii(now)[1], down);
    await dragBy(page, grip(page, 'Sharp zone: sharp down'), 0, -0.04 * short);
    now = await held(page, id);
    near(radii(now)[0], across + 6);
    near(radii(now)[1], down - 4);
    await dragBy(
      page,
      grip(page, 'Sharp zone: all blurred from'),
      0.05 * short,
      0,
    );
    now = await held(page, id);
    expect(now.fade).toBeLessThan(start.fade);
    await expect
      .poll(() => shownIn(page, 'Transition', PLACES))
      .toBeCloseTo(now.fade, 1);

    // Sharp to its right end, blurred past the dashed line, below too.
    await drawn(page);
    const side = Math.min(width, height);
    const [wide, high] = radii(now);
    const all = 1 + now.fade / now.focus;
    const detail = await detailAt(
      page,
      [
        [0.45, 0.55],
        [0.45 + ((wide - 3) / 100) * (side / width), 0.55],
        [0.45, 0.55 + ((high * all + 3) / 100) * (side / height)],
      ],
      6,
    );
    expect(detail[0]).toBeGreaterThan(100);
    expect(detail[1]).toBeGreaterThan(100);
    expect(detail[2]).toBeLessThan(25);

    // Turned by its grip, over it: to the right is a right angle.
    const at = await centerOf(middle(page));
    const turn = grip(page, 'Sharp zone: turn');
    const off = at.y - (await centerOf(turn)).y;
    await dragBy(page, turn, off, off);
    near((await held(page, id)).angle, 90, 4);
  });
}

test('a motion’s arrow holds its way and how far, a spin’s arc how far, a zoom its middle', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), { method: 'motion' });
  const box = await photoBox(page);
  const middleOf = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // Its end, a tenth of the shorter side right and as much up: 45°, both halves long.
  const end = grip(page, 'Motion: way and distance');
  const from = await centerOf(end);
  const was = await held(page, id);
  const by = 0.1 * box.height;
  // A short arrow's grip stands past its end: it is under the hand all the
  // way, and the end under it by where it is let go of.
  const toX = middleOf.x + by - from.x;
  await dragBy(page, end, toX / 3, -by / 3, { letGo: false });
  const under = await centerOf(end);
  expect(
    Math.hypot(under.x - from.x - toX / 3, under.y - from.y + by / 3),
  ).toBeLessThan(1.5);
  await page.mouse.move(from.x + 3 + toX, from.y - 2 - by, { steps: 6 });
  await page.mouse.up();
  let now = await held(page, id);
  expect(from.y).toBeCloseTo(middleOf.y, 0);
  near(now.angle, 45, 1);
  near(now.distance, 2 * Math.SQRT2 * 10);
  expect(await shownIn(page, 'Distance')).toBeCloseTo(now.distance, 1);
  expect(await shownIn(page, 'Angle')).toBeCloseTo(now.angle, 0);
  await undo(page);
  await expect
    .poll(async () => (await held(page, id)).distance)
    .toBe(was.distance);

  const spin = await blurred(page, null, { method: 'spin', spin: 20 });
  await dragTo(page, middle(page), 0.3, 0.6);
  // The arc is as far to either side: its end straight right is half a turn.
  const at = await centerOf(middle(page));
  const arc = grip(page, 'Spin: how far');
  const start = await centerOf(arc);
  await dragBy(page, arc, at.x + 70 - start.x, at.y - start.y);
  now = await held(page, spin);
  near(now.centerX, 30);
  near(now.centerY, 60);
  near(now.spin, 180, 6);

  const zoom = await blurred(page, null, { method: 'zoom', zoom: 30 });
  await dragTo(page, middle(page), 0.25, 0.4);
  now = await held(page, zoom);
  near(now.centerX, 25);
  near(now.centerY, 40);
});

test('a zoom’s middle is sharp where it was dragged, and blurs away from there', async ({
  page,
}) => {
  await blurred(page, squares(900, 600), { method: 'zoom', zoom: 30 });
  await dragTo(page, middle(page), 0.25, 0.4);
  await drawn(page);
  const [there, far] = await detailAt(
    page,
    [
      [0.25, 0.4],
      [0.8, 0.8],
    ],
    5,
  );
  expect(there).toBeGreaterThan(75);
  expect(far).toBeLessThan(30);
});

test('a middle put past the photo is held at the stage’s edge, and pulled back in', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), { method: 'tilt-shift' });
  // Further than the stage goes, a little at a time.
  await dragTo(page, middle(page), 0.98, 0.5);
  await dragTo(page, middle(page), 1.02, 0.5);
  near((await held(page, id)).centerX, 102);
  const { column } = ui(page);
  await column.getByRole('button', { name: new RegExp(`^${PLACES}`) }).click();
  const field = column.getByRole('spinbutton', {
    name: 'Center across',
    exact: true,
  });
  await field.fill('260');
  await field.press('Enter');
  await expect.poll(async () => (await held(page, id)).centerX).toBe(260);
  await expect(middle(page)).toBeInViewport({ ratio: 1 });
  await dragTo(page, middle(page), 0.6, 0.45);
  const now = await held(page, id);
  near(now.centerX, 60);
  near(now.centerY, 45);
});

test('Escape puts back the drag it is in and no other', async ({ page }) => {
  const id = await blurred(page, squares(900, 600), { method: 'iris' });
  await dragTo(page, middle(page), 0.3, 0.3);
  const { centerX, centerY, fade } = await held(page, id);
  near(centerX, 30);
  await dragTo(page, middle(page), 0.7, 0.7, { letGo: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await held(page, id)).toMatchObject({ centerX, centerY });
  await dragBy(page, grip(page, 'Sharp zone: all blurred from'), -40, 0, {
    letGo: false,
  });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await held(page, id)).toMatchObject({ centerX, centerY, fade });
  // The one before is still there to undo.
  await undo(page);
  await expect.poll(async () => (await held(page, id)).centerX).toBe(50);
});

test('by the keys: every handle is reached, said, and moved 1 or 10', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), { method: 'iris' });
  const start = await held(page, id);
  const fade = grip(page, 'Sharp zone: all blurred from');
  await fade.focus();
  await expect(fade).toHaveAttribute('aria-valuetext', `${start.fade}%`);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await held(page, id)).fade)
    .toBe(start.fade + 11);
  await expect(fade).toHaveAttribute('aria-valuetext', `${start.fade + 11}%`);
  await expect(fade).toBeFocused();
  const turn = grip(page, 'Sharp zone: turn');
  await turn.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => (await held(page, id)).angle).toBe(-10);
  await middle(page).focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await held(page, id)).centerY).toBe(60);
});

test('a field’s pins are moved, blur more or less by their ring, and go but the last', async ({
  page,
}) => {
  const id = await blurred(page, squares(900, 600), {
    method: 'field',
    radius: 3,
    pins: [
      { x: 0.25, y: 0.5, blur: 0 },
      { x: 0.75, y: 0.5, blur: 100 },
    ],
  });
  const pin = (number: number) =>
    ui(page).stage.getByRole('button', { name: new RegExp(`^Pin ${number}:`) });
  await dragTo(page, pin(1), 0.3, 0.3);
  let [first, second] = (await held(page, id)).pins;
  near(first.x * 100, 30);
  near(first.y * 100, 30);
  // Its ring, all round, back by the left to straight down: half.
  const at = await centerOf(pin(2));
  const ring = grip(page, 'Pin 2: blur');
  const from = await centerOf(ring);
  await dragBy(page, ring, at.x - 32 - from.x, at.y - from.y);
  await dragBy(page, ring, 32, 32);
  [first, second] = (await held(page, id)).pins;
  near(second.blur, 50, 3);
  await drawn(page);
  const [sharp] = await detailAt(page, [[0.3, 0.3]], 4);
  expect(sharp).toBeGreaterThan(100);
  for (let i = 0; i < 3; i++) await undo(page);
  await expect
    .poll(async () => (await held(page, id)).pins)
    .toEqual([
      { x: 0.25, y: 0.5, blur: 0 },
      { x: 0.75, y: 0.5, blur: 100 },
    ]);
  // ⌫ takes a pin, and never the layer or the last one.
  await pin(2).focus();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await held(page, id)).pins.length).toBe(1);
  await pin(1).focus();
  await page.keyboard.press('Backspace');
  expect((await held(page, id)).pins).toHaveLength(1);
  // A press on the photo where nothing is puts nothing there.
  const box = await photoBox(page);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.8);
  expect((await held(page, id)).pins).toHaveLength(1);
});

test('a path’s points are moved, put on it, made round, and go with their line but the last', async ({
  page,
}) => {
  const line = (y: number) => ({
    closed: false,
    points: [
      { x: 0.2, y },
      { x: 0.8, y },
    ],
  });
  const id = await blurred(page, squares(900, 600), {
    method: 'path',
    centered: false,
    path: [line(0.3), line(0.7)],
  });
  const lines = async () => (await held(page, id)).path;
  const point = (subpath: number, index: number) =>
    page.locator(`[data-point="${subpath}-${index}"]`);
  await dragTo(page, point(0, 1), 0.85, 0.4);
  near((await lines())[0].points[1].x * 100, 85);
  near((await lines())[0].points[1].y * 100, 40);

  // A press on the line puts a point there, and drags it on.
  const box = await photoBox(page);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.85, {
    steps: 5,
  });
  await page.mouse.up();
  let second = (await lines())[1];
  expect(second.points).toHaveLength(3);
  near(second.points[1].x * 100, 50);
  near(second.points[1].y * 100, 85);
  await expect(point(1, 1)).toBeFocused();
  await point(1, 1).click({ modifiers: ['Alt'] });
  second = (await lines())[1];
  expect(second.points[1].out).toBeTruthy();

  // One undo for the round, one for the point.
  await undo(page);
  await undo(page);
  await expect.poll(async () => (await lines())[1].points.length).toBe(2);
  // ⌫ on a line of two takes the line, while there is another.
  await point(1, 0).focus();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await lines()).length).toBe(1);
  await point(0, 0).focus();
  await page.keyboard.press('Delete');
  expect(await lines()).toHaveLength(1);
  expect((await lines())[0].points).toHaveLength(2);
});

test('while a blur or a pixelate is selected, its area dragged too, the photo shows the result', async ({
  page,
}) => {
  /** How many different grays there are in a small square of the stage as painted. */
  const painted = async (x: number, y: number) => {
    const box = await photoBox(page);
    const shot = await page.screenshot({
      clip: {
        x: Math.round(box.x + box.width * x),
        y: Math.round(box.y + box.height * y),
        width: 40,
        height: 40,
      },
    });
    return page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${data}`)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const { data: pixels } = context.getImageData(
        0,
        0,
        bitmap.width,
        bitmap.height,
      );
      let [least, most] = [255, 0];
      for (let i = 0; i < pixels.length; i += 4) {
        least = Math.min(least, pixels[i]);
        most = Math.max(most, pixels[i]);
      }
      return most - least;
    }, shot.toString('base64'));
  };
  const area = { x: 0.1, y: 0.1, width: 0.4, height: 0.4 };
  for (const [toolId, values] of [
    ['layer:blur', { radius: 4 }],
    ['layer:pixelate', { size: 8 }],
  ] as const) {
    await page.goto('/');
    await openWithPicker(page, [squares(900, 600, 15)]);
    await put(page, toolId, { ...values, scope: 'inside', area });
    await drawn(page);
    await expect
      .poll(() => painted(0.2, 0.2), { message: `${toolId} inside` })
      .toBeLessThan(60);
    expect(await painted(0.8, 0.8), `${toolId} outside`).toBeGreaterThan(180);
    // Its frame, on the way: what it leaves is sharp again, what it comes to blurred.
    const frame = ui(page).stage.getByRole('button', {
      name: /Arrow keys move it, Alt with arrow keys resizes it/,
    });
    await dragTo(page, frame, 0.7, 0.7, { letGo: false });
    await expect
      .poll(() => painted(0.78, 0.78), { message: `${toolId} dragged` })
      .toBeLessThan(60);
    await expect.poll(() => painted(0.15, 0.15)).toBeGreaterThan(180);
    await page.mouse.up();
  }
});
