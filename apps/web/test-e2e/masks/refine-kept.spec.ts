import type { Page } from '@playwright/test';
import { addLayer, call, exported, pasteFile, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { expect, test, ui } from '../fixtures';
import {
  blank,
  onScreen,
  pull,
  take,
  title,
  type XY,
} from '../selection/area-draw';
import {
  useSelection as changeSelection,
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
} from '../selection/selection';
import {
  at100,
  DISC,
  edgeSlider,
  edgeValue,
  HAIR,
  hairy,
  hairyPhoto,
  lookAs,
  paint,
  refineIt,
  selectDisc,
  setEdge,
  shot,
  viewOf,
  viewThere,
} from './refined';

/*
 * What a hand refined stays what it was (docs/build/items/S-22.md): with
 * another photo in between, opened again, by an agent, laid over since, and
 * while the stage moves.
 */

const px = (pixels: number) => (100 * pixels) / HAIR[1];

/** Over the top of the disc, hair and all. */
const HEAD: XY[] = [
  [440, 250],
  [520, 195],
  [600, 178],
  [680, 195],
  [760, 250],
];

async function brush(page: Page, which: 'find' | 'add' | 'take', size: number) {
  await ui(page).column.locator(`[data-brush="${which}"]`).click();
  await setEdge(page, 'Brush size', size);
}

/** Refined by hand: values, and a stroke of each kind. */
async function byHand(page: Page) {
  await selectDisc(page, -4);
  await edgeThere(page);
  await refineIt(page);
  await setEdge(page, 'Radius', 6);
  await setEdge(page, 'Move edge', 2);
  await brush(page, 'find', 90);
  await paint(page, HAIR, HEAD, { steps: 1 });
  await brush(page, 'add', 40);
  await paint(
    page,
    HAIR,
    [
      [100, 100],
      [200, 120],
    ],
    { steps: 1 },
  );
  await brush(page, 'take', 30);
  await paint(
    page,
    HAIR,
    [
      [560, 420],
      [640, 430],
    ],
    { steps: 1 },
  );
  // ⌥ while finding: the first edge again.
  await brush(page, 'find', 60);
  await page.keyboard.down('Alt');
  await paint(
    page,
    HAIR,
    [
      [660, 190],
      [760, 250],
    ],
    { steps: 1 },
  );
  await page.keyboard.up('Alt');
  await edgeThere(page);
}

test.describe('on a disk', () => {
  // A private window's room follows the machine's memory: on a small one it
  // is less than the system keeps free, and no project file opens.
  test.use({ diskProfile: true });

  test('refined with strokes, another photo in between, the work opened again and its project: the same mask to the byte', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    const photoId = await openFromDisk(page, await hairyPhoto(page));
    await byHand(page);
    const refined = await maskOf(page);
    const same = async () => {
      await expect(ui(page).stage).toBeVisible();
      await edgeThere(page);
      expect((await maskOf(page))?.digest).toBe(refined?.digest);
    };
    await blank(page, 300, 200);
    await call(page, 'show', { what: 'photo', photoId });
    await same();

    // Kept once it rests, then the address opens it again.
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await same();
    await refineIt(page);
    await expect(edgeValue(page, 'Radius')).toHaveValue('6');
    await expect(edgeValue(page, 'Move edge')).toHaveValue('2');

    const project = await exported(page, { format: 'project' });
    await call(page, 'close_photo', { photoId: null });
    await pasteFile(page, {
      name: 'hair.toollyst',
      mimeType: '',
      buffer: project.bytes,
    });
    await same();
  });
});

test('an agent with the same values and strokes has the hand’s mask to the byte, and the hand goes on from the agent’s', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairy(page);
  await byHand(page);
  const hand = await maskOf(page);
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  /** What the hand's moves are of the photo: whole px of the screen. */
  const places = async (points: XY[]) => {
    const at = await Promise.all(
      points.map((point) => onScreen(page, HAIR, point)),
    );
    const { left, top, width, height } = await ui(page).stage.evaluate(
      (stage) => {
        const { left, top, width, height } = stage.getBoundingClientRect();
        return { left, top, width, height };
      },
    );
    return at.flatMap(([x, y]) => [(x - left) / width, (y - top) / height]);
  };
  await selectDisc(page, -4);
  const stroke = async (brush: string, size: number, points: XY[]) => ({
    brush,
    size: px(size),
    points: await places(points),
  });
  await changeSelection(page, {
    action: 'refine',
    amount: px(6),
    refine: {
      move: px(2),
      strokes: [
        await stroke('find', 90, HEAD),
        await stroke('add', 40, [
          [100, 100],
          [200, 120],
        ]),
        await stroke('take', 30, [
          [560, 420],
          [640, 430],
        ]),
        await stroke('back', 60, [
          [660, 190],
          [760, 250],
        ]),
      ],
    },
  });
  expect((await maskOf(page))?.digest).toBe(hand?.digest);
  await expect(edgeValue(page, 'Radius')).toHaveValue('6');
  await setEdge(page, 'Radius', 0);
  const less = await maskOf(page);
  expect(less?.digest).not.toBe(hand?.digest);
  // Its other values and its strokes stay.
  await expect(edgeValue(page, 'Move edge')).toHaveValue('2');
  expect((await maskOf(page, [[150, 110]]))?.values).toEqual([255]);

  // Nothing said, it is the hand's Auto.
  await selectDisc(page);
  await changeSelection(page, { action: 'refine' });
  const auto = await maskOf(page);
  await selectDisc(page);
  await edgeThere(page);
  await ui(page)
    .column.getByRole('button', { name: 'Auto', exact: true })
    .click();
  expect((await maskOf(page))?.digest).toBe(auto?.digest);

  // Refined in a box by an agent, a hand's value is of all of it.
  await selectDisc(page);
  await changeSelection(page, {
    action: 'refine',
    amount: px(8),
    box: [0.3, 0.1, 0.4, 0.3],
  });
  const [x, y, w, h] = (await maskOf(page))?.box ?? [];
  await expect(edgeValue(page, 'Radius')).toHaveValue('0');
  await setEdge(page, 'Move edge', 20);
  const wide = (await maskOf(page))?.box ?? [];
  expect(wide[3]).toBeGreaterThanOrEqual(h + 36);
  expect(wide[2]).toBeGreaterThanOrEqual(w + 36);
  expect(wide[0]).toBeLessThan(x);
  expect(wide[1]).toBeLessThan(y);
});

test('what an agent proposes to refine is round its picture before it is taken', async ({
  page,
}) => {
  await hairy(page);
  await selectDisc(page);
  await edgeThere(page);
  const before = await maskOf(page);
  await changeSelection(
    page,
    { action: 'refine', amount: px(4), refine: { move: px(30) } },
    'propose',
  );
  await expect(edgeOf(page)).toHaveClass(/z-11/);
  await edgeThere(page);
  expect((await maskOf(page))?.digest).toBe(before?.digest);
});

test('strokes still being found: a mask sent meanwhile has them all', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairy(page);
  await selectDisc(page, -4);
  await edgeThere(page);
  await refineIt(page);
  const strokes = Array.from({ length: 24 }, (_, i) => {
    const turn = (i / 24) * Math.PI * 2;
    const at = (by: number) => [
      (DISC.x + 236 * Math.cos(turn + by)) / HAIR[0],
      (DISC.y + 236 * Math.sin(turn + by)) / HAIR[1],
    ];
    return { brush: 'find', size: px(100), points: [...at(0), ...at(0.2)] };
  });
  await changeSelection(page, { action: 'refine', refine: { strokes } });
  // At once, before they are all there.
  await ui(page).column.locator('[data-send="layer"]').click();
  await expect(
    page.getByText('Made a layer of what is selected').first(),
  ).toBeVisible({ timeout: 30_000 });
  const whole = await maskOf(page);
  const { layerId } = (await addLayer(page, 'layer:fill', {
    color: '#ffffff',
  })) as { layerId: string };
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await call(page, 'move', { photoId: null, id: layerId, direction: 'down' });
  const { base64, mimeType } = await exported(page);
  const off = await page.evaluate(
    async ({ base64, mimeType }) => {
      const mask = await (
        window as unknown as {
          __photoE2E: { selectionMask(): Promise<{ data: Uint8Array }> };
        }
      ).__photoE2E.selectionMask();
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], {
          type: mimeType,
        }),
      );
      const context = new OffscreenCanvas(
        bitmap.width,
        bitmap.height,
      ).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let [white, dark] = [0, 0];
      for (let p = 0; p < mask.data.length; p++) {
        const least = Math.min(...data.subarray(p * 4, p * 4 + 3));
        if (!mask.data[p] && least < 253) white++;
        if (mask.data[p] === 255 && least > 140) dark++;
      }
      return { white, dark };
    },
    { base64, mimeType },
  );
  expect(off).toEqual({ white: 0, dark: 0 });
  expect((await maskOf(page))?.digest).toBe(whole?.digest);
});

test('refined again after the photo was changed by it: under the hand and let go it is the same at 100%, found where it first was', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairy(page);
  await selectDisc(page);
  await edgeThere(page);
  await refineIt(page);
  await setEdge(page, 'Radius', 30);
  const first = await maskOf(page);
  // All but it made dark, by a layer over the photo.
  await addLayer(page, 'layer:adjust', { brightness: -80, contrast: 60 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  expect((await maskOf(page))?.digest).toBe(first?.digest);
  await at100(page);
  await lookAs(page, 'mask');
  const thumb = await edgeSlider(page, 'Radius').boundingBox();
  if (!thumb) throw new Error('no slider');
  const [x, y] = [thumb.x + thumb.width / 2, thumb.y + thumb.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 6, y, { steps: 3 });
  await expect(viewOf(page)).toHaveAttribute('data-live', '');
  await viewThere(page, 'mask');
  const held = await shot(page);
  await page.mouse.up();
  await expect(viewOf(page)).not.toHaveAttribute('data-live', '');
  await viewThere(page, 'mask');
  const let_ = await shot(page);
  const off = await page.evaluate(
    async ([a, b]) => {
      const pixels = async (png: string) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const context = new OffscreenCanvas(
          bitmap.width,
          bitmap.height,
        ).getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, bitmap.width, bitmap.height)
          .data as Uint8ClampedArray;
      };
      const [was, is] = [await pixels(a), await pixels(b)];
      let most = 0;
      let lit = 0;
      for (let i = 0; i < was.length; i++) {
        most = Math.max(most, Math.abs(was[i] - is[i]));
        if (was[i] > 30 && was[i] < 220) lit++;
      }
      return { most, lit };
    },
    [held.png, let_.png],
  );
  expect(off.lit).toBeGreaterThan(1000);
  expect(off.most).toBeLessThanOrEqual(2);
  expect((await maskOf(page))?.digest).not.toBe(first?.digest);
});

test('on black the photo is never bare where it isn’t selected: through zooms, pans and a value dragged', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairy(page);
  await selectDisc(page);
  await edgeThere(page);
  await refineIt(page);
  await lookAs(page, 'black');
  /** At each frame, whether places off what is selected are black. */
  await viewOf(page).evaluate((view) => {
    const own = window as unknown as {
      __bare: string[];
      __frames: number;
      __done: boolean;
    };
    own.__bare = [];
    own.__frames = 0;
    own.__done = false;
    const copy = new OffscreenCanvas(1, 1).getContext('2d', {
      willReadFrequently: true,
    });
    const look = () => {
      const [under, ...two] = [...view.querySelectorAll('canvas')];
      const picture = view.getBoundingClientRect();
      const stage = view.closest('[data-stage]')?.getBoundingClientRect();
      const front = two.find((canvas) => canvas.style.opacity === '1');
      if (!copy || !stage) return;
      const alpha = (canvas: HTMLCanvasElement, x: number, y: number) => {
        const at = canvas.getBoundingClientRect();
        if (x < at.left || y < at.top || x >= at.right || y >= at.bottom) {
          return null;
        }
        copy.clearRect(0, 0, 1, 1);
        copy.drawImage(
          canvas,
          ((x - at.left) * canvas.width) / at.width,
          ((y - at.top) * canvas.height) / at.height,
          1,
          1,
          0,
          0,
          1,
          1,
        );
        return copy.getImageData(0, 0, 1, 1).data[3];
      };
      // The corners of the photo, and its left side: none of it selected.
      for (const [u, v] of [
        [0.03, 0.04],
        [0.97, 0.04],
        [0.03, 0.96],
        [0.97, 0.96],
        [0.1, 0.5],
        [0.2, 0.9],
      ]) {
        const x = picture.left + picture.width * u;
        const y = picture.top + picture.height * v;
        if (
          x < stage.left ||
          x >= stage.right - 1 ||
          y < stage.top ||
          y >= stage.bottom - 1
        ) {
          continue;
        }
        const shown =
          (front && alpha(front, x, y)) ??
          (under.style.opacity === '1' ? alpha(under, x, y) : 0);
        if ((shown ?? 0) < 250) {
          own.__bare.push(`${own.__frames}: ${u} ${v} ${shown}`);
        }
      }
      own.__frames++;
      if (!own.__done) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const middle = await onScreen(page, HAIR, [DISC.x, DISC.y]);
  await page.mouse.move(...middle);
  await page.keyboard.down('ControlOrMeta');
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, i < 6 ? -60 : 60);
    await page.waitForTimeout(40);
  }
  await page.keyboard.up('ControlOrMeta');
  await page.keyboard.press('ControlOrMeta+=');
  await page.waitForTimeout(150);
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(i % 2 ? 90 : -40, i < 7 ? 80 : -80);
    await page.waitForTimeout(30);
  }
  const thumb = await edgeSlider(page, 'Soften edge').boundingBox();
  if (!thumb) throw new Error('no slider');
  await pull(
    page,
    [
      [thumb.x + 6, thumb.y + thumb.height / 2],
      [thumb.x + 26, thumb.y + thumb.height / 2],
      [thumb.x + 10, thumb.y + thumb.height / 2],
    ],
    { steps: 12 },
  );
  await viewThere(page, 'black');
  const seen = await page.evaluate(() => {
    const own = window as unknown as {
      __bare: string[];
      __frames: number;
      __done: boolean;
    };
    own.__done = true;
    return { bare: own.__bare.slice(0, 8), frames: own.__frames };
  });
  expect(seen.frames).toBeGreaterThan(40);
  expect(seen.bare).toEqual([]);
});

test('on 100 MP at 100% a line of 3 px is where the hand was, to a pixel', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const size: XY = [8700, 11600];
  await start(page);
  await blank(page, ...size);
  await selectArea(page, { kind: 'rect', xy: [0.4, 0.4, 0.01, 0.01] });
  await edgeThere(page);
  await refineIt(page);
  await setEdge(page, 'Brush size', 3);
  await ui(page).column.locator('[data-brush="add"]').click();
  await page.mouse.move(400, 400);
  await at100(page).catch(async () => {
    for (let i = 0; i < 12; i++) await page.keyboard.press('ControlOrMeta+=');
  });
  const box = await ui(page).stage.evaluate((stage) => {
    const { left, top } = stage.getBoundingClientRect();
    return { left, top };
  });
  const [from, to]: XY[] = [
    [300, 300],
    [500, 380],
  ];
  await pull(page, [from, to], { steps: 25 });
  const along = Array.from({ length: 9 }, (_, i) => {
    const t = (i + 1) / 10;
    return [
      from[0] + (to[0] - from[0]) * t - box.left,
      from[1] + (to[1] - from[1]) * t - box.top,
    ] as XY;
  });
  const across = along.flatMap(([x, y]) =>
    [-5, -4, 0, 4, 5].map((by): XY => [x, y + by]),
  );
  const { values = [] } = (await maskOf(page, across)) ?? {};
  for (let i = 0; i < along.length; i++) {
    const [a, b, on, c, d] = values.slice(i * 5, i * 5 + 5);
    expect(on, `the middle at ${along[i]}`).toBeGreaterThan(200);
    expect([a, b, c, d]).toEqual([0, 0, 0, 0]);
  }
  await expect(title(page)).toContainText('Refine selection');
  await take(page, 'm');
});
