import type { Page } from '@playwright/test';
import { undoOnce } from '../color/develop';
import {
  addLayer,
  call,
  exported,
  openImage,
  photoOf,
  pngSize,
  start,
} from '../engine/agent';
import { noiseModel, noisyPhoto } from '../engine/models/noise';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  pixelPng,
  settle,
  test,
  ui,
} from '../fixtures';
import { openValues } from '../screens/column';
import { shownOnCrop } from './crop';

/*
 * The crop's tool (docs/build/items/S-15.md, unit 2): a frame on the photo
 * as it is developed, leveled by a press, a line or a ruler, in any shape,
 * and taken back.
 */

type XY = [number, number];
type Rgb = [number, number, number];
type Rect = { x: number; y: number; width: number; height: number };

const [W, H] = [900, 600];

/** Blocks of 100 px in colors of their own. */
const blocks = (x: number, y: number): Rgb => {
  const [i, j] = [Math.floor(x / 100), Math.floor(y / 100)];
  return [60 + i * 14, 60 + j * 22, 60 + ((i + j) % 5) * 30];
};
const png = (color = blocks, width = W, height = H) => ({
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: pixelPng(width, height, color),
});

const stage = (page: Page) => page.locator('[data-crop-stage]');
const frame = (page: Page) => page.locator('[data-crop-frame]');
const handle = (page: Page, name: string) =>
  stage(page).getByRole('button', { name: `${name}. Arrow keys move it.` });
const options = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Crop', exact: true });
const button = (page: Page, name: string | RegExp) =>
  options(page).getByRole('button', { name, exact: true });

type Step = { id: string; toolId: string; values: Record<string, unknown> };
const canvas = async (page: Page): Promise<Step[]> =>
  ((await photoOf(page, null, 'layers')) as { canvas?: Step[] }).canvas ?? [];
const valuesOf = async (page: Page, toolId: string) =>
  (await canvas(page)).find((step) => step.toolId === toolId)?.values;
/** The photo's document, whatever of it is selected. */
const written = async (page: Page) => {
  const { selected: _, ...rest } = (await photoOf(
    page,
    null,
    'layers',
  )) as Record<string, unknown>;
  return JSON.stringify(rest);
};
/** The same, its numbers to a millionth: a place moved there and back is that near. */
const nearly = (photo: string) =>
  photo.replaceAll(/\d+\.\d+/g, (number) => String(+(+number).toFixed(6)));
const sizeOf = async (page: Page) => {
  const { width, height } = pngSize((await exported(page)).bytes);
  return [width, height];
};

const lookAtPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

async function take(page: Page) {
  await page.keyboard.press('c');
  await expect(stage(page)).toBeVisible();
  // The photo goes to its place under it, and what was said of its opening lies over the corner a while.
  await settle(page);
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
}
const putDown = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveCount(0);
};

/** Where a place of what the frame is on is on the screen, 0–1. */
async function onStage(page: Page, [x, y]: XY): Promise<XY> {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('nothing to crop');
  return [box.x + box.width * x, box.y + box.height * y];
}
async function pull(page: Page, from: XY, to: XY, { up = true } = {}) {
  await page.mouse.move(...(await onStage(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await onStage(page, to)), { steps: 6 });
  if (up) await page.mouse.up();
}
/** Drags the straightening ruler: 8 px is a degree. */
async function pullRuler(page: Page, degrees: number, { up = true } = {}) {
  const ruler = options(page).getByRole('slider', { name: 'Straighten' });
  const box = await ruler.boundingBox();
  if (!box) throw new Error('no ruler');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - degrees * 8, y, { steps: 6 });
  if (up) await page.mouse.up();
}

/** Drags round the frame's middle, from right of the frame, clockwise. */
async function turnBeside(page: Page, degrees: number, { up = true } = {}) {
  const frame = await page.locator('[data-crop-frame]').boundingBox();
  if (!frame) throw new Error('no frame');
  const [x, y] = [frame.x + frame.width / 2, frame.y + frame.height / 2];
  const far = frame.width / 2 + 24;
  await page.mouse.move(x + far, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    const at = ((degrees * i) / 6) * (Math.PI / 180);
    await page.mouse.move(x + far * Math.cos(at), y + far * Math.sin(at));
  }
  if (up) await page.mouse.up();
}

const apart = (a: number[], b: readonly number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

test('looking at the crop changes nothing: no step, no undo, nothing drawn, the photo where it was', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await addLayer(page, 'layer:adjust', { exposure: 1 });
  await settle(page);
  const before = await written(page);
  const place = () => page.locator('[data-stage] canvas').first().boundingBox();
  const at = await place();
  // Told each time the photo is calculated.
  await page.evaluate(() => {
    const stage = document.querySelector('[data-stage]');
    const host = window as unknown as { __busy: number };
    host.__busy = 0;
    if (!stage) throw new Error('no stage');
    new MutationObserver(() => {
      if (stage.getAttribute('aria-busy') === 'true') host.__busy++;
    }).observe(stage, { attributeFilter: ['aria-busy'] });
  });
  await take(page);
  await settle(page);
  expect(await place()).toEqual(at);
  // On the photo itself: no other picture of it was made.
  await expect(page.locator('[data-whole]')).toHaveCount(0);
  await putDown(page);
  await settle(page);
  expect(await place()).toEqual(at);
  await expect(page.locator('[data-whole], [data-framed]')).toHaveCount(0);
  expect(await written(page)).toBe(before);
  expect(
    await page.evaluate(() => (window as unknown as { __busy: number }).__busy),
  ).toBe(0);
  await undoOnce(page);
  expect(await written(page)).not.toBe(before);
});

test('a cropped photo is seen whole, as developed, its frame where it was, and comes back whole', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await addLayer(page, 'layer:adjust', { exposure: 20 });
  const all = Array.from(
    { length: 6 },
    (_, k): XY => [(Math.floor(k * 1.7) + 0.5) / 9, ((k * 2) % 6) / 6 + 1 / 12],
  );
  await settle(page);
  const whole = await exported(page);
  await take(page);
  const developed = await shownOnCrop(page, all);
  await putDown(page);

  const area = { x: 1 / 3, y: 1 / 6, width: 1 / 3, height: 1 / 2 };
  await addLayer(page, 'layer:crop', { area });
  await lookAtPhoto(page);
  await settle(page);
  const place = () => page.locator('[data-stage] canvas').first().boundingBox();
  // As it is cropped: a third of its width, half of its height.
  await expect
    .poll(async () => {
      const box = await place();
      return box && box.width / box.height;
    })
    .toBeCloseTo(1, 2);
  const cropped = await place();
  // Every frame from the press on is watched: the middle of what is kept.
  await page.evaluate(() => {
    const seen: number[][] = [];
    (window as unknown as { __seen: number[][] }).__seen = seen;
    const read = new OffscreenCanvas(1, 1).getContext('2d', {
      willReadFrequently: true,
    });
    const look = () => {
      const canvases = [...document.querySelectorAll('[data-stage] canvas')]
        .filter((each) => getComputedStyle(each).visibility === 'visible')
        .toReversed() as HTMLCanvasElement[];
      const frame = document
        .querySelector('[data-crop-frame]')
        ?.getBoundingClientRect();
      const top = canvases[0]?.getBoundingClientRect();
      const box = frame ?? top;
      if (box && read) {
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        read.clearRect(0, 0, 1, 1);
        for (const each of canvases) {
          const on = each.getBoundingClientRect();
          const [u, v] = [(x - on.left) / on.width, (y - on.top) / on.height];
          if (u < 0 || v < 0 || u > 1 || v > 1 || !each.width) continue;
          read.drawImage(
            each,
            -Math.floor(u * each.width),
            -Math.floor(v * each.height),
          );
          break;
        }
        seen.push([...read.getImageData(0, 0, 1, 1).data]);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await take(page);
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  const now = await shownOnCrop(page, all);
  for (const [k, color] of now.entries()) {
    expect(apart(color, developed[k]), `${all[k]}`).toBeLessThanOrEqual(3);
  }
  const box = await frame(page).boundingBox();
  const room = await stage(page).boundingBox();
  if (!box || !room) throw new Error('not laid out');
  expect((box.x - room.x) / room.width).toBeCloseTo(area.x, 2);
  expect((box.y - room.y) / room.height).toBeCloseTo(area.y, 2);
  expect(box.width / room.width).toBeCloseTo(area.width, 2);
  await putDown(page);
  await settle(page);
  expect(await place()).toEqual(cropped);
  const seen = await page.evaluate(
    () => (window as unknown as { __seen: number[][] }).__seen,
  );
  const middle = developed.length ? seen[0] : [];
  expect(seen.length).toBeGreaterThan(5);
  for (const color of seen) {
    expect(apart(color, middle), color.join()).toBeLessThanOrEqual(3);
  }

  // Wide open again, it is the photo it was before.
  await take(page);
  await pull(page, [area.x, area.y], [-0.1, -0.1]);
  await pull(page, [area.x + area.width, area.y + area.height], [1.1, 1.1]);
  await putDown(page);
  expect((await exported(page)).bytes.equals(whole.bytes)).toBe(true);
});

test('the frame and its sides are dragged, picked and put, or moved by the arrows, one undo each', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await take(page);
  const area = async () =>
    ((await valuesOf(page, 'layer:crop'))?.area ?? null) as Rect | null;
  const near = async (want: Rect) => {
    await expect
      .poll(async () => {
        const now = await area();
        return now
          ? Math.max(
              ...(['x', 'y', 'width', 'height'] as const).map((key) =>
                Math.abs(now[key] - want[key]),
              ),
            )
          : 1;
      })
      .toBeLessThan(0.006);
  };
  await pull(page, [1, 1], [0.7, 0.8]);
  await near({ x: 0, y: 0, width: 0.7, height: 0.8 });
  await pull(page, [0.3, 0.3], [0.4, 0.4]);
  await near({ x: 0.1, y: 0.1, width: 0.7, height: 0.8 });
  await pull(page, [0.1, 0.5], [0.3, 0.6]);
  await near({ x: 0.3, y: 0.1, width: 0.5, height: 0.8 });
  // Called off, it is as it was.
  await pull(page, [0.8, 0.9], [0.5, 0.5], { up: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await near({ x: 0.3, y: 0.1, width: 0.5, height: 0.8 });
  await expect(stage(page)).toBeVisible();

  // Pressed, then pressed where it goes.
  await page.mouse.click(...(await onStage(page, [0.8, 0.9])));
  await expect(handle(page, 'Bottom right corner')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.waitForTimeout(450);
  await page.mouse.click(...(await onStage(page, [0.6, 0.7])));
  await near({ x: 0.3, y: 0.1, width: 0.3, height: 0.6 });

  // By the keys: a corner by pixels, the frame by hundredths.
  await handle(page, 'Top left corner').focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  const box = await stage(page).boundingBox();
  const moved = 30 / (box?.width ?? 1);
  await near({ x: 0.3 + moved, y: 0.1, width: 0.3 - moved, height: 0.6 });
  await frame(page).focus();
  await page.keyboard.press('ArrowDown');
  await near({ x: 0.3 + moved, y: 0.11, width: 0.3 - moved, height: 0.6 });

  await undoOnce(page);
  await near({ x: 0.3 + moved, y: 0.1, width: 0.3 - moved, height: 0.6 });
  // The three presses were one.
  await undoOnce(page);
  await near({ x: 0.3, y: 0.1, width: 0.3, height: 0.6 });
  for (let i = 0; i < 4; i++) await undoOnce(page);
  await expect.poll(() => canvas(page)).toEqual([]);
  await expect(stage(page)).toBeVisible();
});

test('a paper, a ratio of one’s own and either on its side come out in that shape, to the pixel', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await take(page);
  await button(page, 'More shapes and guides').click();
  const shape = async (width: number, height: number, name: string) => {
    const [w, h] = await sizeOf(page);
    expect(Math.abs(w - (h * width) / height), name).toBeLessThanOrEqual(1);
  };
  for (const [name, width, height] of [
    ['A4', 297, 210],
    ['4×6', 6, 4],
    ['5×7', 7, 5],
    ['8×10', 10, 8],
    ['3:2', 3, 2],
    ['4:3', 4, 3],
  ] as const) {
    await button(page, name).click();
    await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
    await shape(width, height, name);
    await page.keyboard.press('x');
    await shape(height, width, `${name} on its side`);
    await button(page, /^Turn the shape on its side/).click();
    await shape(width, height, name);
  }
  const wide = options(page).getByRole('spinbutton', {
    name: 'Width of the shape',
  });
  await wide.fill('2.35');
  await wide.press('Enter');
  const high = options(page).getByRole('spinbutton', {
    name: 'Height of the shape',
  });
  await high.fill('1');
  await high.press('Enter');
  await shape(2.35, 1, 'its own');
  // Dragged, it keeps its shape.
  const box = await frame(page).boundingBox();
  const room = await stage(page).boundingBox();
  if (!box || !room) throw new Error('not laid out');
  const corner: XY = [
    (box.x + box.width - room.x) / room.width,
    (box.y + box.height - room.y) / room.height,
  ];
  await pull(page, corner, [corner[0] - 0.3, corner[1] - 0.05]);
  await shape(2.35, 1, 'dragged');
  await expectNoCutText(page, 'Crop');
  await expectNoHorizontalOverflow(page);
});

test('X is the brush’s again once a brush is in hand', async ({ page }) => {
  await start(page);
  await openImage(page, png());
  await take(page);
  await page.keyboard.press('x');
  await expect.poll(async () => (await sizeOf(page)).join('×')).toBe('400×600');
  await putDown(page);
  const before = await written(page);
  await page.keyboard.press('b');
  await page.keyboard.press('x');
  expect(await written(page)).toBe(before);
});

test('what it is composed by goes on with O, turns with Shift+O, and is still there the next time', async ({
  page,
}) => {
  // Twice the toasts of opening are waited out.
  test.setTimeout(60_000);
  await start(page);
  await openImage(page, png());
  await take(page);
  const guide = page.locator('[data-guide]');
  await expect(guide).toHaveAttribute('data-guide', 'thirds');
  for (const next of ['grid', 'diagonal', 'triangle']) {
    await page.keyboard.press('o');
    await expect(guide).toHaveAttribute('data-guide', next);
  }
  await page.keyboard.press('Shift+O');
  await expect(guide).toHaveAttribute('data-way', '1');
  await page.keyboard.press('o');
  await expect(guide).toHaveAttribute('data-guide', 'golden');
  await page.keyboard.press('Shift+O');
  await expect(guide).not.toHaveAttribute('data-way', /./);
  await page.keyboard.press('o');
  await expect(guide).toHaveAttribute('data-guide', 'spiral');
  await page.keyboard.press('Shift+O');
  await expect(guide).toHaveAttribute('data-way', '2');
  await page.keyboard.press('o');
  await expect(guide).toHaveCount(0);
  for (let i = 0; i < 6; i++) await page.keyboard.press('o');
  await expect(guide).toHaveAttribute('data-guide', 'spiral');

  // Home, not the work's own address: there the photo is asked for again.
  await start(page);
  await openImage(page, png());
  await take(page);
  await expect(guide).toHaveAttribute('data-guide', 'spiral');
  await expect(guide).toHaveAttribute('data-way', '2');
  await button(page, 'More shapes and guides').click();
  const spiral = options(page).getByRole('button', { name: 'Golden spiral' });
  await expect(spiral).toHaveAttribute('aria-pressed', 'true');
});

/** The sea under a sky, leaning `degrees` clockwise. */
const sea = (degrees: number) =>
  png((x, y) => {
    const line = H * 0.45 + (x - W / 2) * Math.tan((degrees * Math.PI) / 180);
    const part = Math.min(1, Math.max(0, y + 0.5 - line + 0.5));
    return [200, 210, 220].map((sky, i) =>
      Math.round(sky + ([20, 60, 90][i] - sky) * part),
    ) as Rgb;
  });
const angleOf = async (page: Page) =>
  Number((await valuesOf(page, 'layer:transform'))?.angle ?? 0);

test('dragged beside its frame the photo turns with the hand, one undo; Escape leaves it as it was', async ({
  page,
}) => {
  await start(page);
  await openImage(page, sea(3));
  await take(page);
  // Against the way the horizon leans: level again.
  await turnBeside(page, -3);
  await expect.poll(() => angleOf(page)).not.toBe(0);
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.3);
  await turnBeside(page, 5);
  await expect
    .poll(async () => Math.abs((await angleOf(page)) - 2))
    .toBeLessThan(0.4);
  await undoOnce(page);
  await expect
    .poll(async () => Math.abs((await angleOf(page)) + 3))
    .toBeLessThan(0.3);
  await turnBeside(page, 20, { up: false });
  await expect(page.locator('[data-guide="grid"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.3);
  await expect(page.locator('[data-crop-stage]')).toBeVisible();
  // As far as it turns, however far the hand goes round.
  await turnBeside(page, 170);
  await expect.poll(() => angleOf(page)).toBe(45);
});

test('it is leveled by its own horizon, by a line drawn, or by the ruler, one undo each', async ({
  page,
}) => {
  await start(page);
  await openImage(page, sea(3));
  await take(page);
  await button(page, 'Auto level').click();
  await expect.poll(() => angleOf(page)).not.toBe(0);
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.3);
  // Leveled already: the same again.
  await button(page, 'Auto level').click();
  const said = page.getByText('The photo is level already');
  await expect(said).toBeVisible();
  // It goes by itself, off what it stands over.
  await expect(said).toBeHidden({ timeout: 15_000 });
  await undoOnce(page);
  await expect.poll(() => canvas(page)).toEqual([]);

  // Along the horizon, by the button.
  const along = (x: number): XY => [
    x,
    0.45 + ((x - 0.5) * W * Math.tan((3 * Math.PI) / 180)) / H,
  ];
  await button(page, 'Draw a line that should be level').click();
  await pull(page, along(0.1), along(0.9));
  await expect.poll(() => angleOf(page)).not.toBe(0);
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.1);
  await expect(
    button(page, 'Draw a line that should be level'),
  ).toHaveAttribute('aria-pressed', 'false');
  await undoOnce(page);
  await expect.poll(() => canvas(page)).toEqual([]);

  // With the key down, a line is what is drawn; let go, the frame is.
  await page.keyboard.down('Control');
  await pull(page, along(0.2), along(0.8));
  await page.keyboard.up('Control');
  await expect.poll(() => angleOf(page)).not.toBe(0);
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.1);
  await undoOnce(page);
  await expect.poll(() => canvas(page)).toEqual([]);

  // Pressed at one end, then at the other.
  await button(page, 'Draw a line that should be level').click();
  await page.mouse.click(...(await onStage(page, along(0.15))));
  await page.mouse.click(...(await onStage(page, along(0.85))));
  await expect.poll(() => angleOf(page)).not.toBe(0);
  expect(Math.abs((await angleOf(page)) + 3)).toBeLessThan(0.1);
  await undoOnce(page);

  // The ruler: the photo leans with it, a grid over it, and is set once.
  await pullRuler(page, -4, { up: false });
  await expect(page.locator('[data-guide]')).toHaveAttribute(
    'data-guide',
    'grid',
  );
  await expect(options(page).getByText('−4°')).toBeVisible();
  const leaning = () =>
    page
      .locator('[data-whole] canvas')
      .first()
      .evaluate((each) => {
        const { a, b } = new DOMMatrix(getComputedStyle(each).transform);
        return (Math.atan2(b, a) * 180) / Math.PI;
      });
  await expect.poll(leaning).toBeCloseTo(-4, 1);
  expect(await canvas(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(options(page).getByText('−4°')).toHaveCount(0);
  expect(await canvas(page)).toEqual([]);
  await expect(stage(page)).toBeVisible();
  await pullRuler(page, -4);
  await expect.poll(() => angleOf(page)).toBe(-4);
  await undoOnce(page);
  await expect.poll(() => canvas(page)).toEqual([]);
});

test('a photo with no horizon stays as it is, and it says so', async ({
  page,
}) => {
  await start(page);
  await openImage(
    page,
    png((x, y) => {
      const v = 128 + 90 * Math.sin(Math.hypot(x - 450, y - 300) / 24);
      return [v, v, v].map(Math.round) as Rgb;
    }),
  );
  await take(page);
  await button(page, 'Auto level').click();
  await expect(page.getByText('No clear horizon was found')).toBeVisible();
  expect(await canvas(page)).toEqual([]);
});

test('empty corners are cut off, kept or filled once it leans; its frame has none of them', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await take(page);
  const corners = options(page).getByRole('toolbar', { name: 'Empty corners' });
  await expect(corners).toBeHidden();
  await pullRuler(page, 6);
  await expect(corners).toBeVisible();
  const [width] = await sizeOf(page);
  expect(width).toBeLessThan(W);
  await corners.getByRole('button', { name: 'Keep' }).click();
  await expect.poll(async () => (await sizeOf(page))[0]).toBeGreaterThan(W);
  await corners.getByRole('button', { name: 'Cut off' }).click();
  await expect.poll(async () => (await sizeOf(page))[0]).toBe(width);
});

test('starting over is one undo, and what is on the photo is what it was', async ({
  page,
}) => {
  await start(page);
  await openImage(page, png());
  await addLayer(page, 'layer:adjust', {
    exposure: -40,
    mask: 'ellipse',
    maskArea: { x: 0.55, y: 0.2, width: 0.2, height: 0.3 },
  });
  const before = await written(page);
  await take(page);
  await expect(button(page, 'Start over')).toBeDisabled();
  await button(page, 'Rotate').click();
  await button(page, 'Flip').click();
  await pullRuler(page, 5);
  await expect.poll(() => angleOf(page)).toBe(5);
  await button(page, 'Square').click();
  await expect
    .poll(async () => (await valuesOf(page, 'layer:crop'))?.aspect)
    .toBe('1:1');
  const framed = await written(page);
  await button(page, 'Start over').click();
  await expect.poll(() => canvas(page)).toEqual([]);
  expect(nearly(await written(page))).toBe(nearly(before));
  await undoOnce(page);
  await expect.poll(() => written(page)).toBe(framed);
});

test('taken and put down over what models made, none of them runs', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const model = await noiseModel(page);
  await start(page);
  await openImage(page, noisyPhoto());
  await addLayer(page, 'layer:denoise', {});
  await addLayer(page, 'layer:crop', {
    area: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
  });
  await exported(page);
  const runs = model.tiles.length;
  expect(runs).toBeGreaterThan(0);
  await openValues(page);
  await take(page);
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  await putDown(page);
  await exported(page);
  expect(model.tiles.length).toBe(runs);
});
