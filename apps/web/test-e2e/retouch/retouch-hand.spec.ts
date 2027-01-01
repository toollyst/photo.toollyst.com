import type { Page } from '@playwright/test';
import { holdFrames, lateFrames } from '../color/color';
import { addLayer, call } from '../engine/agent';
import { expect, notBusy, openWithPicker, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { at100 } from '../masks/refined';
import { largeScene } from '../screens/add-sheet';
import { onScreen, photoBox, type XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import {
  drawn,
  openWall,
  press,
  type RetouchTool,
  retouched,
  retouchStage,
  SPOTS,
  setLine,
  stroke,
  takeRetouch,
  WALL,
} from './retouch';

/*
 * A hand that retouches (docs/build/items/S-30.md): what it takes, whether
 * every stroke goes in, where it goes and how wide, and what is seen from
 * the moment it lets go.
 */

const LARGE: XY = [6000, 4000];

/** A photo of 24 MP on the stage. */
async function openLarge(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await notBusy(page, {
    timeout: 30_000,
  });
  await settle(page);
}

const strokesOf = async (page: Page) =>
  (await retouched(page)).flatMap(({ strokes }) => strokes);

test('each of the five is a press or two away, or its key, and the photo never moves for it', async ({
  page,
}) => {
  await openWall(page);
  const place = await photoBox(page);
  const names: Record<RetouchTool, string> = {
    erase: 'Erase',
    heal: 'Heal',
    clone: 'Clone stamp',
    patch: 'Patch',
    dodge: 'Dodge and burn',
    rub: 'Rubbing',
  };
  const { editor, column } = ui(page);
  const tile = editor
    .getByRole('toolbar', { name: 'Photo tools' })
    .getByRole('button', {
      name: new RegExp(`^(${Object.values(names).join('|')})$`),
    });
  const title = column.getByRole('heading', { level: 2 });
  for (const [tool, name] of Object.entries(names)) {
    if (tool !== 'patch') {
      await takeRetouch(page, tool as RetouchTool);
      await expect(title).toContainText(name);
      expect(await photoBox(page)).toEqual(place);
      await page.keyboard.press('v');
      await expect(retouchStage(page)).toHaveCount(0);
    }
    // The group's tile has the one used last: then another among its options.
    await tile.click();
    if (!(await title.textContent())?.includes(name)) {
      await column.locator(`[data-group-tool="${tool}"]`).click();
    }
    await expect(title).toContainText(name);
    expect(await photoBox(page)).toEqual(place);
    await page.keyboard.press('v');
    expect(await photoBox(page)).toEqual(place);
  }
});

test('thirty spots pressed a fifth of a second apart on 24 MP all go in; one taken back before its answer never comes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openLarge(page);
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 60);
  const before = await undos(page);
  for (let i = 0; i < 30; i++) {
    await press(page, LARGE, [500 + (i % 10) * 540, 900 + (i / 10) * 700]);
    await page.waitForTimeout(200);
  }
  // Each finds its place in turn: on a slow machine the last are a while.
  await expect
    .poll(async () => (await strokesOf(page)).length, { timeout: 60_000 })
    .toBe(30);
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual(['heal']);
  expect(await undos(page)).toBe(before + 30);
  await drawn(page);
  await press(page, LARGE, [3000, 3500]);
  await page.keyboard.press('ControlOrMeta+z');
  await drawn(page);
  await page.waitForTimeout(500);
  expect(await strokesOf(page)).toHaveLength(30);
  expect(await undos(page)).toBe(before + 30);
});

test('a curve 5 px wide at 100 % goes where the pointer went; 1 and 5000 px are brushes too', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openLarge(page);
  await at100(page);
  await takeRetouch(page, 'dodge');
  await setLine(page, 'Brush size', 5);
  const way = Array.from(
    { length: 40 },
    (_, i): XY => [2850 + i * 8, 2000 + Math.round(60 * Math.sin(i / 6))],
  );
  await stroke(page, LARGE, way, { steps: 1 });
  const [made] = await strokesOf(page);
  const line = made.points.flatMap((x, i, all) =>
    i % 2 ? [] : [[x * LARGE[0], all[i + 1] * LARGE[1]] as XY],
  );
  /** How far a place is from the line painted, in pixels. */
  const off = ([x, y]: XY) =>
    Math.min(
      ...line.slice(1).map(([bx, by], i) => {
        const [ax, ay] = line[i];
        const [dx, dy] = [bx - ax, by - ay];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1),
          ),
        );
        return Math.hypot(x - ax - t * dx, y - ay - t * dy);
      }),
    );
  expect(
    Math.max(...way.map(([x, y]) => off([x + 0.5, y + 0.5]))),
  ).toBeLessThanOrEqual(1);
  expect(Math.round((made.size * LARGE[1]) / 100)).toBe(5);
  for (const size of [1, 5000]) {
    await setLine(page, 'Brush size', size);
    await press(page, LARGE, [3000, 2100]);
    await expect
      .poll(async () => (await strokesOf(page)).at(-1)?.size ?? 0)
      .toBeCloseTo((100 * size) / LARGE[1], 4);
  }
});

test('a pen pressed harder paints wider, and how hard the mouse is pressed is nothing', async ({
  page,
}) => {
  await openWall(page);
  await takeRetouch(page, 'dodge');
  await setLine(page, 'Brush size', 40);
  await setLine(page, 'Strength', 100);
  await setLine(page, 'Softness', 0);
  await keepPicture(page, 'before');
  const device = await page.context().newCDPSession(page);
  const pen = async (type: string, at: XY, force: number) => {
    const [x, y] = await onScreen(page, WALL, at);
    await device.send('Input.dispatchMouseEvent', {
      type: type as 'mouseMoved',
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      force,
      pointerType: 'pen',
    });
  };
  await pen('mousePressed', [200, 500], 0.1);
  for (let i = 1; i <= 30; i++) {
    await pen('mouseMoved', [200 + i * 10, 500], 0.1 + i * 0.03);
  }
  await pen('mouseReleased', [500, 500], 0);
  await drawn(page);
  const [made] = await strokesOf(page);
  expect(made.pressure?.length).toBe(made.points.length / 2);
  expect(made.pressure?.at(-1) ?? 0).toBeGreaterThan(0.9);
  await keepPicture(page, 'painted');
  /** How high what was painted is at a column of the photo. */
  const high = (x: number) =>
    page.evaluate((x) => {
      const { __pictures: all } = window as unknown as {
        __pictures: Record<string, ImageData>;
      };
      const [a, b] = [all.before, all.painted];
      let count = 0;
      for (let y = 0; y < a.height; y++) {
        const i = (y * a.width + x) * 4;
        if (a.data[i] !== b.data[i]) count++;
      }
      return count;
    }, x);
  const [thin, thick] = [await high(230), await high(480)];
  expect(thin).toBeLessThan(20);
  expect(thick).toBeGreaterThan(thin + 12);
  await stroke(page, WALL, [
    [600, 500],
    [700, 500],
  ]);
  expect((await strokesOf(page)).at(-1)?.pressure).toBeUndefined();
});

type Frames = { at: number; colors: number[][]; rough: number }[];

/** Notes what each frame shows at pixels of the photo, and how rough the picture is in a square round the first: the stage's canvases, one over another. */
async function watch(page: Page, places: readonly XY[]) {
  const points = await Promise.all(
    places.map((place) => onScreen(page, WALL, place)),
  );
  await page.evaluate((points) => {
    const host = window as unknown as {
      __frames: { at: number; colors: number[][]; rough: number }[];
      __stop: boolean;
    };
    Object.assign(host, { __frames: [], __stop: false });
    const side = 12;
    const copy = new OffscreenCanvas(side, side);
    const context = copy.getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const look = () => {
      const parts = [
        ...document.querySelectorAll<HTMLCanvasElement | HTMLImageElement>(
          '[data-stage] canvas, [data-stage] img',
        ),
      ].filter(
        (each) =>
          (each instanceof HTMLImageElement ? each.naturalWidth : each.width) >
            0 && getComputedStyle(each).visibility !== 'hidden',
      );
      const ratio = window.devicePixelRatio;
      let rough = 0;
      const colors = points.map(([x, y], n) => {
        context.clearRect(0, 0, side, side);
        for (const each of parts) {
          const box = each.getBoundingClientRect();
          context.globalAlpha = Number(getComputedStyle(each).opacity);
          context.imageSmoothingQuality = 'high';
          context.drawImage(
            each,
            (box.left - x) * ratio + side / 2,
            (box.top - y) * ratio + side / 2,
            box.width * ratio,
            box.height * ratio,
          );
        }
        const { data } = context.getImageData(0, 0, side, side);
        if (!n) {
          for (let i = 0; i < data.length - 4; i += 4) {
            if ((i / 4 + 1) % side) rough += Math.abs(data[i] - data[i + 4]);
          }
        }
        const i = ((side / 2) * side + side / 2) * 4;
        return [...data.slice(i, i + 3)];
      });
      host.__frames.push({ at: performance.now(), colors, rough });
      if (!host.__stop) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, points);
  return () =>
    page.evaluate(() => {
      const host = window as unknown as { __frames: Frames; __stop: boolean };
      host.__stop = true;
      return host.__frames;
    });
}

const apartBy = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((n, c) => Math.abs(n - b[c])));

for (const how of ['whole', 'at 100 %', 'the first of all'] as const) {
  test(`from the moment it is let go no frame has the spot back, the rest as another, or what was mended blurred: ${how}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const near = how === 'at 100 %';
    const first = how === 'the first of all';
    if (first) await lateFrames(page);
    await openWall(page);
    // Something over it, so the photo is worked out again under it.
    if (!first) await addLayer(page, 'layer:adjust', { exposure: 0.1 });
    if (near) await at100(page);
    for (const tool of first
      ? (['clone'] as const)
      : (['heal', 'clone'] as const)) {
      await takeRetouch(page, tool);
      await setLine(page, 'Brush size', 30);
      const spot = SPOTS[tool === 'heal' ? 0 : 1];
      if (tool === 'clone') {
        await press(page, WALL, [spot[0] + 90, spot[1] + 40], { alt: true });
      }
      await stroke(page, WALL, [spot, [spot[0] + 2, spot[1]]], { hold: true });
      // Away from the ring and the marks of the stroke.
      const far: XY[] = [
        [spot[0] + 200, spot[1] + 150],
        [spot[0] + 160, spot[1] - 90],
        [spot[0] - 120, spot[1] + 120],
      ];
      const done = await watch(page, [[spot[0] + 1, spot[1] + 1], ...far]);
      await page.waitForTimeout(first ? 300 : 60);
      // The photo stood there by its file until now.
      if (first) await holdFrames(page, 400);
      await page.mouse.up();
      const [x, y] = await onScreen(page, WALL, [850, 580]);
      await page.mouse.move(x, y + 60);
      await drawn(page);
      await page.waitForTimeout(100);
      const frames = await done();
      const last = frames[frames.length - 1];
      expect(Math.min(...last.colors[0]), tool).toBeGreaterThan(60);
      const healed = frames.findIndex(
        ({ colors }) => apartBy(colors[0], last.colors[0]) <= 6,
      );
      expect(healed).toBeGreaterThanOrEqual(0);
      for (const { at, colors, rough } of frames.slice(healed)) {
        const said = `${tool} ${Math.round(at - frames[healed].at)} ms`;
        expect(apartBy(colors[0], last.colors[0]), said).toBeLessThanOrEqual(6);
        if (near) expect(rough, said).toBeGreaterThan(0.8 * last.rough);
      }
      for (const { colors } of frames) {
        for (const [i] of far.entries()) {
          expect(
            apartBy(colors[i + 1], frames[0].colors[i + 1]),
          ).toBeLessThanOrEqual(2);
        }
      }
      await page.keyboard.press('v');
    }
  });
}

test('a title over the photo is never covered by what goes under it, on its way or let go of', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openWall(page);
  // A solid box, for a title's letters.
  const TITLE = [255, 238, 0];
  await addLayer(page, 'layer:shape', {
    fill: '#ffee00',
    placement: {
      x: 300 / 900,
      y: 190 / 600,
      width: 120 / 900,
      height: 60 / 600,
      rotation: 0,
    },
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await drawn(page);
  /** It shows, or through the cover of what is on its way: never the wall's blue. */
  const shows = async (what: string, act: () => Promise<void>) => {
    const done = await watch(page, [
      [340, 210],
      [355, 214],
    ]);
    await act();
    await drawn(page);
    await page.waitForTimeout(100);
    const frames = await done();
    for (const { colors } of frames) {
      for (const color of colors) expect(color[2], what).toBeLessThan(60);
    }
    for (const color of frames[frames.length - 1].colors) {
      expect(apartBy(color, TITLE), what).toBeLessThanOrEqual(2);
    }
  };
  for (const tool of ['heal', 'clone', 'dodge'] as const) {
    await takeRetouch(page, tool);
    await setLine(page, 'Brush size', 30);
    if (tool === 'clone') {
      await press(page, WALL, [250, 420], { alt: true });
    }
    await shows(tool, async () => {
      await stroke(page, WALL, [
        [286, 200],
        [360, 215],
      ]);
      // What the next would copy, in the brush.
      await page.mouse.move(...(await onScreen(page, WALL, [345, 212])));
      await page.waitForTimeout(100);
    });
  }
  await takeRetouch(page, 'patch');
  await stroke(page, WALL, [
    [270, 180],
    [380, 180],
    [380, 260],
    [270, 260],
    [270, 182],
  ]);
  await expect(page.locator('[data-patch-edge]')).toBeVisible();
  await shows('patch', () =>
    stroke(page, WALL, [
      [280, 240],
      [380, 400],
    ]),
  );
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual([
    'heal',
    'clone',
    'dodge',
    'patch',
    'shape',
  ]);
});

test('Undo lets go of what was laid at once', async ({ page }) => {
  await openWall(page);
  await keepPicture(page, 'before');
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 30);
  await press(page, WALL, SPOTS[0]);
  await expect.poll(async () => (await strokesOf(page)).length).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('canvas[data-strokes-over]')).toHaveCount(0);
  await drawn(page);
  await keepPicture(page, 'undone');
  expect(await apart(page, 'before', 'undone')).toMatchObject({ count: 0 });
});
