import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { startWithEveryModel } from '../engine/models/every-model';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { closeValues, openValues, pickStep } from '../screens/column';
import { hand } from '../selection/area-finger';
import {
  blurred,
  DEPTH_IS_BLUE,
  depths,
  drawn,
  grip,
  held,
  middle,
  ON,
  offAt,
  painted,
  photoBox,
  squares,
} from './blur';

/*
 * A blur under a finger, for the phone's and the tablet's tests
 * (docs/build/items/S-16.md, criterion 13): its places on the photo, its
 * tools in a phone's row or beside the values, and its ways in the sheet.
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;
/** A place of the photo (0–1) as `hand` counts, on a photo of 600 × 400. */
const px = (x: number, y: number): [number, number] => [x * 600, y * 400];

const near = (value: number, to: number, within = 1) =>
  expect(Math.abs(value - to), `${value} for ${to}`).toBeLessThanOrEqual(
    within,
  );

/** Puts a tool of the blur in hand from the values, where they are. */
export async function take(page: Page, name: string) {
  const column = await openValues(page);
  await column.getByRole('button', { name, exact: true }).tap();
  await closeValues(page);
  await settle(page);
}

/** What the tool in hand has, in a phone's row or in the column. */
export const own = (page: Page) => ui(page).editor.locator('[data-bar]').last();

export function blurByFinger() {
  test.describe.configure({ timeout: 90_000 });

  test('a sharp band is dragged by a finger, its grips 44 px', async ({
    page,
  }) => {
    const id = await blurred(page, squares(600, 400), {
      method: 'tilt-shift',
      radius: 3,
    });
    await closeValues(page);
    const finger = await hand(page);
    for (const each of await ui(page)
      .stage.locator('[data-grip], [data-point]')
      .all()) {
      const box = await each.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    await finger.drag([px(0.5, 0.5), px(0.4, 0.65)]);
    let now = await held(page, id);
    near(now.centerX, 40);
    near(now.centerY, 65);
    const start = now;
    // A grip, from where it stands down by a tenth of the shorter side.
    const photo = await photoBox(page);
    const short = Math.min(photo.width, photo.height);
    const at = await grip(page, 'Sharp band: sharp to').boundingBox();
    if (!at) throw new Error('no grip');
    const spot = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    await finger.touch('touchStart', [spot]);
    for (let i = 1; i <= 5; i++) {
      await finger.touch('touchMove', [
        { x: spot.x, y: spot.y + (short * 0.1 * i) / 5 },
      ]);
    }
    await finger.lift([{ x: spot.x, y: spot.y + short * 0.1 }]);
    now = await held(page, id);
    near(now.focus, start.focus + 10);

    // With the ways and the values up, the photo is still there to be dragged.
    await openValues(page);
    await expect(middle(page)).toBeVisible();
  });

  test('pins are put by a tap, and lines drawn', async ({ page }) => {
    const id = await blurred(page, squares(600, 400), { method: 'field' });
    const finger = await hand(page);
    await take(page, 'Place pins');
    await finger.tap(px(0.25, 0.3));
    await expect.poll(async () => (await held(page, id)).pins.length).toBe(2);
    let { pins } = await held(page, id);
    near(pins[1].x * 100, 25);
    expect(pins[1].blur).toBe(0);
    await expect(
      own(page).getByRole('group', { name: 'Pin blur' }).getByRole('slider'),
    ).toBeVisible();
    await own(page).getByRole('button', { name: 'Remove pin 2' }).tap();
    await expect.poll(async () => (await held(page, id)).pins.length).toBe(1);
    ({ pins } = await held(page, id));
    expect(pins[0].blur).toBe(100);

    if (isPhone(page)) {
      await own(page).getByRole('button', { name: 'Done' }).tap();
      await expect(page.locator('[data-place-surface]')).toHaveCount(0);
    }
    const column = await openValues(page);
    await column.locator('[data-method="path"]').tap();
    await expect.poll(async () => (await held(page, id)).method).toBe('path');
    await take(page, 'Draw lines');
    await finger.drag([px(0.3, 0.8), px(0.7, 0.85)]);
    const { path } = await held(page, id);
    expect(path).toHaveLength(2);
    near(path[1].points[1].x * 100, 70);
    await own(page).getByRole('button', { name: 'Make it round' }).tap();
    expect((await held(page, id)).path[1].points[1].in).toBeTruthy();
  });

  test('what is in focus is tapped, widened, looked at and painted', async ({
    page,
  }) => {
    await startWithEveryModel(page, {
      items: ['depth'],
      nearness: DEPTH_IS_BLUE,
    });
    await openWithPicker(page, [depths()]);
    const id = await blurred(page, null, {
      method: 'depth',
      radius: 3,
      focalDepth: 60,
    });
    const finger = await hand(page);
    await take(page, 'Pick focus');
    const focus = async () => (await held(page, id)).focalDepth;
    await finger.tap(px(...ON.near));
    await expect.poll(focus).toBeLessThan(5);
    await drawn(page);
    expect(await offAt(page, [ON.near])).toEqual([0]);
    // Without a ⇧: the switch, or the row's chip.
    await (isPhone(page)
      ? own(page).getByRole('button', { name: 'Widen' })
      : own(page).getByRole('switch', { name: 'Widen' })
    ).tap();
    await finger.tap(px(...ON.middle));
    await expect.poll(focus).toBeGreaterThan(10);
    await drawn(page);
    expect(await offAt(page, [ON.near, ON.middle])).toEqual([0, 0]);
    await own(page).getByRole('button', { name: 'Show depth' }).tap();
    await expect(painted(page)).toHaveAttribute('data-painted', 'there');
    await own(page).getByRole('button', { name: 'Show depth' }).tap();
    await expect(painted(page)).toHaveAttribute('data-painted', 'none');

    if (isPhone(page)) {
      await own(page).getByRole('button', { name: 'Done' }).tap();
    }
    await take(page, 'Paint focus');
    const colors = async () =>
      (await held(page, id)).focusStrokes.map((each) => each.color);
    await own(page).getByRole('button', { name: 'Blurry' }).tap();
    await finger.drag([px(0.14, 0.55), px(0.22, 0.55)]);
    await expect.poll(colors).toEqual(['#ffffff']);
    // Sharp again: a phone's row has the one button, let up.
    await own(page)
      .getByRole('button', { name: isPhone(page) ? 'Blurry' : 'Sharp' })
      .tap();
    await finger.drag([px(0.14, 0.3), px(0.22, 0.3)]);
    await expect.poll(colors).toEqual(['#ffffff', '#000000']);
    await expectNoHorizontalOverflow(page);
  });

  test('in Korean, the ways, the values and the rows stand on one line', async ({
    page,
  }) => {
    await page.goto('/ko');
    await openWithPicker(page, [squares(600, 400)]);
    for (const method of ['field', 'path', 'iris', 'motion']) {
      const { stepId } = (await call(page, 'add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: { method },
        layerId: null,
      })) as { stepId: string };
      await pickStep(page, stepId);
      const column = await openValues(page);
      await expect(column.locator('[data-method]')).toHaveCount(14);
      expect(await wrappedLabels(page), method).toEqual([]);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      const tool = { field: '핀 놓기', path: '선 긋기' }[method];
      if (tool) {
        await take(page, tool);
        expect(await wrappedLabels(page), tool).toEqual([]);
        await expectNoCutText(page);
        await expectNoHorizontalOverflow(page);
        if (isPhone(page)) {
          await own(page).getByRole('button', { name: '완료' }).tap();
        }
      }
    }
    expect((await steps(page)).length).toBe(4);
  });
}
