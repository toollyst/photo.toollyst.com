import type { Locator, Page } from '@playwright/test';
import { call, start } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { expectFingerSized } from '../polish';
import { takePhotoTool } from '../screens/column';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  pixelUnder,
  undoOn,
  type XY,
} from './area-draw';
import { maskOf, selectedNow } from './selection';

/*
 * The area tools under a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-20.md): all five, the loupe over what the finger
 * hides, a pinch in the middle of an outline, and what a phone's row and
 * its sheet of options give.
 */

type Spot = { x: number; y: number };
const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;
const pieces = (page: Page) => page.locator('[data-first-point]');
const loupe = (page: Page) => page.locator('[data-loupe]');

export async function hand(page: Page) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: Spot[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints,
    });
  const spot = async (x: number, y: number): Promise<Spot> => {
    const [left, top] = await onScreen(page, SIZE, [x, y]);
    return { x: left, y: top };
  };
  const press = async (at: Spot) => {
    await touch('touchStart', [at]);
    await touch('touchEnd', []);
  };
  /** Rests, then up: from a finger flung away the browser takes the next tap as stopping it. */
  const lift = async (at: Spot[]) => {
    await page.waitForTimeout(150);
    await touch('touchMove', at);
    await touch('touchEnd', []);
  };
  return {
    touch,
    spot,
    lift,
    /** One finger by these pixels of the canvas, and up. */
    async drag(places: XY[], { up = true, steps = 6 } = {}) {
      const [first, ...rest] = await Promise.all(
        places.map(([x, y]) => spot(x, y)),
      );
      await touch('touchStart', [first]);
      let from = first;
      for (const to of rest) {
        for (let i = 1; i <= steps; i++) {
          await touch('touchMove', [
            {
              x: from.x + ((to.x - from.x) * i) / steps,
              y: from.y + ((to.y - from.y) * i) / steps,
            },
          ]);
        }
        from = to;
      }
      if (up) await lift([from]);
    },
    async tap(...places: XY[]) {
      for (const [x, y] of places) await press(await spot(x, y));
    },
    /** On a button, where a finger would. */
    async on(button: Locator) {
      await button.scrollIntoViewIfNeeded();
      await settle(page);
      const box = await button.boundingBox();
      if (!box) throw new Error('not on the page');
      await press({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    },
  };
}
type Hand = Awaited<ReturnType<typeof hand>>;

/** The tool in hand of the group, taken from the photo's tools or changed for another. */
export async function pick(page: Page, { on }: Hand, name: string) {
  const { editor, column } = ui(page);
  if (!(await areaStage(page).count())) {
    await on(
      editor
        .getByRole('toolbar', { name: 'Photo tools' })
        .getByRole('button')
        .first(),
    );
    await expect(areaStage(page)).toBeVisible();
  }
  if (isPhone(page)) {
    await on(editor.getByRole('button', { name: /^Tool: / }));
    await on(page.getByRole('menuitem', { name, exact: true }));
    await expect(
      editor.getByRole('button', { name: `Tool: ${name}` }),
    ).toBeVisible();
  } else {
    const chip = column
      .locator('[data-bar]')
      .getByRole('button', { name, exact: true });
    await on(chip);
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  await settle(page);
}

const done = (page: Page) =>
  ui(page).editor.locator('[data-bar]').getByRole('button', {
    name: 'Done',
    exact: true,
  });
const discard = (page: Page) =>
  ui(page).editor.getByRole('button', { name: 'Discard points' });

/** A disc of one color on another, its edge known. */
async function disc(page: Page) {
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'ellipse',
      fill: '#203040',
      placement: { x: 0.25, y: 0.125, width: 0.5, height: 0.75, rotation: 0 },
    },
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
}

export function areaByFinger() {
  test.beforeEach(async ({ page }) => {
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    // That the agent made it is said over the foot of the page, where the tools are.
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await settle(page);
  });

  test('a finger draws with all five, and what it hides is over it', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { drag, lift, tap, spot, on } = finger;
    await disc(page);
    await pick(page, finger, 'Rectangle');
    await drag(
      [
        [100, 100],
        [260, 220],
      ],
      { up: false },
    );
    // The pixel under it, and clear of it.
    const under = await spot(260, 220);
    const [x, y] = await pixelUnder(page, SIZE, [under.x, under.y]);
    await expect(loupe(page).locator('[data-loupe-pixel]')).toHaveAttribute(
      'data-loupe-pixel',
      `${x} ${y}`,
    );
    const glass = await loupe(page).boundingBox();
    expect(glass && glass.y + glass.height).toBeLessThanOrEqual(under.y - 20);
    await lift([under]);
    await expect(loupe(page)).toHaveCount(0);
    const box = (await maskOf(page))?.box ?? [];
    expect(box[0]).toBeGreaterThan(97);
    expect(box[2]).toBeGreaterThan(155);

    await pick(page, finger, 'Ellipse');
    await drag([
      [300, 100],
      [450, 200],
    ]);
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('ellipse');
    await pick(page, finger, 'Lasso');
    await drag([
      [500, 60],
      [580, 60],
      [580, 200],
      [500, 200],
    ]);
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('lasso');

    // Corners, then the first of them again.
    await call(page, 'selection', {
      photoId: null,
      action: 'deselect',
      ids: null,
      amount: null,
      color: null,
      refine: null,
    });
    await pick(page, finger, 'Polygon');
    await tap([60, 60], [240, 60], [240, 240]);
    await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
    await tap([64, 66]);
    await expect(pieces(page)).toHaveCount(0);
    expect((await maskOf(page, [[200, 100]]))?.values).toEqual([255]);
    // All the way round in one go, and Done.
    await drag([
      [300, 300],
      [420, 300],
      [420, 380],
      [300, 380],
    ]);
    await expect(pieces(page)).toHaveAttribute('data-pieces', '1');
    await on(done(page));
    await expect(pieces(page)).toHaveCount(0);
    await expect(areaStage(page)).toBeVisible();
    expect((await maskOf(page, [[360, 340]]))?.values).toEqual([255]);

    // Round the disc, near its edge: the line keeps to it.
    await pick(page, finger, 'Magnetic lasso');
    const around = Array.from({ length: 24 }, (_, i): XY => {
      const turn = (i / 24) * Math.PI * 2;
      return [300 + 152 * Math.cos(turn), 200 + 152 * Math.sin(turn)];
    });
    await drag(around, { steps: 3 });
    await expect(pieces(page)).toBeVisible();
    await expect(done(page)).toBeEnabled();
    await on(done(page));
    await expect(pieces(page)).toHaveCount(0);
    const mask = await maskOf(page, [
      [300, 200],
      [160, 200],
      [300, 60],
    ]);
    expect(mask?.values).toEqual([255, 255, 255]);
    const area = Math.PI * 150 * 150;
    expect(Math.abs((mask?.all ?? 0) - area) / area).toBeLessThan(0.03);
  });

  test('a finger that rests finds its place; two fingers zoom, and no point goes or comes with them', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { drag, touch, lift, tap, spot, on } = finger;
    await pick(page, finger, 'Polygon');
    // Resting first, then moved: a corner where it is let go of, no line.
    const [from, to] = [await spot(100, 100), await spot(160, 140)];
    await touch('touchStart', [from]);
    await page.waitForTimeout(350);
    for (const share of [0.3, 0.6, 1]) {
      await touch('touchMove', [
        {
          x: from.x + (to.x - from.x) * share,
          y: from.y + (to.y - from.y) * share,
        },
      ]);
    }
    await expect(loupe(page)).toBeVisible();
    await lift([to]);
    await expect(pieces(page)).toHaveAttribute('data-points', '1');
    // Near, and quick: two points all the same.
    await tap([300, 100], [340, 100]);
    await expect(pieces(page)).toHaveAttribute('data-pieces', '3');

    // A pinch: its first finger puts no point, and the photo is larger.
    const before = await photoBox(page);
    const [a, b] = [await spot(280, 200), await spot(320, 200)];
    await touch('touchStart', [a]);
    await touch('touchStart', [a, b]);
    for (const by of [10, 25, 45]) {
      await touch('touchMove', [
        { x: a.x - by, y: a.y },
        { x: b.x + by, y: b.y },
      ]);
    }
    await lift([
      { x: a.x - 45, y: a.y },
      { x: b.x + 45, y: b.y },
    ]);
    const after = await photoBox(page);
    expect(after.width).toBeGreaterThan(before.width * 1.5);
    await expect(pieces(page)).toHaveAttribute('data-pieces', '3');
    // Two quick taps, near and in one place, leave the zoom as it is.
    const mid = await pixelUnder(page, SIZE, [
      before.left + before.width / 2,
      before.top + before.height / 2,
    ]);
    await tap([mid[0], mid[1]]);
    await tap([mid[0], mid[1]]);
    expect((await photoBox(page)).width).toBeCloseTo(after.width, 0);
    await expect(pieces(page)).toHaveCount(0);
    expect(await selectedNow(page)).toBeDefined();

    // The Undo of the dock gives them back; dropped, it does too.
    await on(undoOn(page));
    await expect(pieces(page)).toHaveAttribute('data-pieces', '4');
    await on(discard(page));
    await expect(pieces(page)).toHaveCount(0);
    await expect(discard(page)).toBeDisabled();
    expect(await selectedNow(page)).toBeUndefined();

    // Its own drag called off by a second finger.
    await pick(page, finger, 'Rectangle');
    await drag([mid, [mid[0] + 30, mid[1] + 30]], { up: false });
    const [c, d] = [
      await spot(mid[0], mid[1]),
      await spot(mid[0] + 40, mid[1]),
    ];
    await touch('touchStart', [c, d]);
    await touch('touchEnd', []);
    expect(await selectedNow(page)).toBeUndefined();
  });

  test('everything the finger presses is 44 px, and nothing moves the photo', async ({
    page,
  }) => {
    await takePhotoTool(page, 'Rectangle');
    await settle(page);
    const { editor, column } = ui(page);
    const bar = isPhone(page) ? editor.locator('[data-bar]') : column;
    const place = await photoBox(page);
    for (const change of ['add', 'subtract', 'intersect', 'replace']) {
      const tile = bar.locator(`[data-change="${change}"]`);
      await tile.tap();
      await expect(tile).toHaveAttribute('aria-pressed', 'true');
      expect(await photoBox(page)).toEqual(place);
    }
    await expectFingerSized({
      change: bar.locator('[data-change="add"]'),
      done: isPhone(page) ? done(page) : bar.getByRole('switch').locator('..'),
      ...(isPhone(page)
        ? {
            tool: bar.getByRole('button', { name: 'Tool: Rectangle' }),
            options: bar.getByRole('button', { name: 'Options' }),
            invert: bar.getByRole('button', { name: 'Invert selection' }),
            deselect: bar.getByRole('button', { name: 'Deselect' }),
            discard: discard(page),
          }
        : {
            tool: bar.getByRole('button', { name: 'Ellipse', exact: true }),
            shape: bar.getByRole('combobox', { name: 'Its shape' }),
          }),
    });
  });
}
