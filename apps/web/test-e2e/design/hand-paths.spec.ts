import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  near as sameColor,
  start,
} from '../engine/agent';
import { expect, pixelPng, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched, setLine } from '../retouch/retouch';
import { photoBox, type XY } from '../selection/area-draw';
import {
  type Handled,
  MOD,
  paths,
  penOn,
  press,
  scaleOf,
  spot,
  undo,
} from './pen';

/*
 * The pencil's four ways and the path eraser's three, by hand
 * (docs/build/items/S-51.md).
 */

const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);

/** Draws through these pixels of the photo, a move for each. */
async function draw(page: Page, places: readonly XY[], size?: XY) {
  const [first, ...rest] = await Promise.all(
    places.map((at) => spot(page, at, size)),
  );
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const at of rest) await page.mouse.move(...at);
  await page.mouse.up();
}

const along = (count: number, at: (t: number) => XY): XY[] =>
  Array.from({ length: count }, (_, i) => at(i / (count - 1)));

/** Places on the curves of a path, close together. */
const curve = (points: readonly Handled[]): XY[] =>
  points.slice(1).flatMap((to, i) => {
    const from = points[i];
    const [b, c] = [from.out ?? from, to.in ?? to];
    return along(40, (t) => {
      const u = 1 - t;
      const on = (axis: 'x' | 'y') =>
        u ** 3 * from[axis] +
        3 * u * u * t * b[axis] +
        3 * u * t * t * c[axis] +
        t ** 3 * to[axis];
      return [on('x'), on('y')];
    });
  });

const far = (places: readonly XY[], from: readonly XY[]) =>
  Math.max(
    ...places.map(([x, y]) =>
      Math.min(...from.map(([a, b]) => Math.hypot(a - x, b - y))),
    ),
  );

const WAVE = along(80, (t) => [200 + 800 * t, 400 + 120 * Math.sin(t * 9)]);

test.beforeEach(async ({ page }) => {
  await stubPaper(page);
  await start(page);
});

test('a line drawn by hand is a few curves within 3 px of the screen of it, one undo, and goes on from its end', async ({
  page,
}) => {
  await penOn(page, 'n');
  await setLine(page, 'Smoothness', 0);
  const before = await undos(page);
  await draw(page, WAVE);
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  expect(await undos(page)).toBe(before + 1);
  const [{ path, id }] = await paths(page);
  expect(path[0].closed).toBe(false);
  expect(path[0].points.length).toBeLessThan(25);
  const scale = await scaleOf(page);
  expect(far(WAVE, curve(path[0].points)) * scale).toBeLessThan(3);

  // From its end on, it is the same line.
  await expect(page.locator('[data-open-ends="2"]')).toBeAttached();
  const [x, y] = WAVE[WAVE.length - 1];
  await draw(
    page,
    along(20, (t) => [x + 150 * t, y - 100 * t]),
  );
  await expect
    .poll(async () => (await paths(page))[0].path[0].points.at(-1)?.x)
    .toBeGreaterThan(x + 140);
  const all = await paths(page);
  expect(all).toHaveLength(1);
  expect(all[0].id).toBe(id);
  await undo(page);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(0);
});

test('a rough circle becomes a true one, and strokes one after another all come', async ({
  page,
}) => {
  await penOn(page, 'n');
  await way(page, 'shape').click();
  const circle = (cx: number, r: number) =>
    along(50, (t) => [
      cx + (r + 4 * Math.sin(t * 40)) * Math.cos(t * 6.4),
      400 + (r + 3 * Math.cos(t * 30)) * Math.sin(t * 6.4),
    ]);
  await draw(page, circle(300, 120));
  await draw(page, circle(700, 90));
  const shapes = async () =>
    (await retouched(page)).filter(({ kind }) => kind === 'shape');
  await expect.poll(async () => (await shapes()).length).toBe(2);
  for (const { values } of await shapes()) {
    expect(values.shape).toBe('ellipse');
  }
});

test('what was drawn stands until the photo shows it, stroke after stroke', async ({
  page,
}) => {
  const size: XY = [6000, 4000];
  await penOn(page, 'n', size);
  await way(page, 'blob').click();
  const across = (y: number) =>
    draw(
      page,
      along(12, (t) => [1500 + 3000 * t, y]),
      size,
    );
  const drawn = async (count: number) => {
    await expect.poll(async () => (await paths(page, size)).length).toBe(count);
    await expect(page.locator('[data-ink]')).toHaveCount(0);
    await settle(page);
  };
  // The stage shows the photo's own picture from its first layer on.
  await across(400);
  await drawn(1);
  const rows = [1200, 2200, 3200];
  const box = await photoBox(page);
  await page.evaluate(
    ({ rows, box, wide }) => {
      type Seen = { gone: number; colors: string[] };
      const seen: Seen[] = [];
      Object.assign(window, { __seen: seen });
      const at = box.width / wide;
      /** What the stage shows in the middle of each stroke, one canvas over another. */
      const colors = () => {
        const pen = new OffscreenCanvas(1, 1).getContext('2d');
        return rows.map((y) => {
          for (const canvas of document.querySelectorAll<HTMLCanvasElement>(
            '[data-stage] canvas:not([data-strokes-over])',
          )) {
            const { left, top, width } = canvas.getBoundingClientRect();
            if (!width || !canvas.checkVisibility({ visibilityProperty: true }))
              continue;
            const scale = canvas.width / width;
            pen?.drawImage(
              canvas,
              -Math.round((box.left + 3000 * at - left) * scale),
              -Math.round((box.top + y * at - top) * scale),
            );
          }
          return String(pen?.getImageData(0, 0, 1, 1).data.slice(0, 3));
        });
      };
      let gone = 0;
      let stands = 0;
      seen.push({ gone, colors: colors() });
      new MutationObserver(() => {
        const ink = document.querySelector('[data-ink]');
        const now = Number(ink?.getAttribute('data-ink') ?? 0);
        gone += Math.max(0, stands - now);
        if (now < stands) seen.push({ gone, colors: colors() });
        stands = now;
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-ink'],
      });
    },
    { rows, box, wide: size[0] },
  );
  for (const y of rows) await across(y);
  await drawn(4);
  const [bare, ...seen] = await page.evaluate(
    () =>
      (
        window as unknown as {
          __seen: { gone: number; colors: string[] }[];
        }
      ).__seen,
  );
  const [none] = bare.colors;
  expect(bare.colors).toEqual([none, none, none]);
  const last = seen[seen.length - 1];
  const [ink] = last.colors;
  expect(ink).not.toBe(none);
  expect(last).toEqual({ gone: 3, colors: [ink, ink, ink] });
  // Whenever one goes, the photo is drawn with it.
  for (const { gone, colors } of seen) {
    expect(colors.slice(0, gone)).toEqual(Array(gone).fill(ink));
  }
});

test('a stroke painted is a filled shape, one with what it touches of its color', async ({
  page,
}) => {
  await penOn(page, 'n');
  await way(page, 'blob').click();
  await draw(
    page,
    along(20, (t) => [300 + 300 * t, 300]),
  );
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  await draw(
    page,
    along(20, (t) => [450, 200 + 250 * t]),
  );
  await expect
    .poll(async () => (await paths(page))[0].path[0].points.length)
    .toBeGreaterThan(8);
  const all = await paths(page);
  expect(all).toHaveLength(1);
  expect(all[0].values.strokeWidth ?? 0).toBe(0);
  await settle(page);
  const [on, off] = await colorsAt(page, [
    [0.375, 0.375],
    [0.1, 0.1],
  ]);
  expect(sameColor(on, [255, 255, 255])).toBe(true);
  expect(sameColor(off, [255, 255, 255])).toBe(false);
});

test('a pen pressed harder paints a thicker stroke, the shape as the hand saw it', async ({
  page,
}) => {
  await penOn(page, 'n');
  await way(page, 'blob').click();
  await setLine(page, 'Brush size', 100);
  await setLine(page, 'Smoothness', 0);
  const device = await page.context().newCDPSession(page);
  const pen = async (type: string, at: XY, force: number) => {
    const [x, y] = await spot(page, at);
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
  await pen('mousePressed', [300, 400], 0.1);
  for (let i = 1; i <= 30; i++) {
    await pen('mouseMoved', [300 + i * 20, 400], 0.1 + i * 0.03);
  }
  await pen('mouseReleased', [900, 400], 0);
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [{ path }] = await paths(page);
  const high = (from: number, to: number) => {
    const ys = curve([...path[0].points, path[0].points[0]])
      .filter(([x]) => x > from && x < to)
      .map(([, y]) => y);
    return Math.max(...ys) - Math.min(...ys);
  };
  // 100 px at the hardest: a third of it by a third of the way.
  expect(high(480, 520)).toBeGreaterThan(30);
  expect(high(480, 520)).toBeLessThan(55);
  expect(high(840, 880)).toBeGreaterThan(85);
});

test('a line drawn near an edge in the photo lies on it', async ({ page }) => {
  // Dark to the left of x 600, light to the right.
  await openImage(page, {
    name: 'edge.png',
    mimeType: 'image/png',
    buffer: pixelPng(1200, 800, (x) =>
      x < 600 ? [30, 30, 40] : [220, 215, 200],
    ),
  });
  await page.keyboard.press('n');
  await way(page, 'edge').click();
  await draw(
    page,
    along(40, (t) => [604 + 6 * Math.sin(t * 12), 150 + 500 * t]),
  );
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [{ path }] = await paths(page);
  for (const [x] of curve(path[0].points)) {
    expect(Math.abs(x - 600)).toBeLessThan(2);
  }
});

const filled = (x: number, y: number) => ({
  shape: 'rect',
  fill: '#cc3344',
  placement: { x, y, width: 0.15, height: 0.2, rotation: 0 },
});

test('the eraser cuts shapes and lines in one undo, and only what is selected', async ({
  page,
}) => {
  await penOn(page, 'p');
  await press(page, [100, 600]);
  await press(page, [1100, 600]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  await addLayer(page, 'layer:shape', filled(0.4, 0.65));
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await page.keyboard.press('Shift+E');
  await expect(ui(page).column).toContainText('On every shape and line');
  const before = await undos(page);
  const down = along(20, (t) => [560, 450 + 300 * t] as XY);
  await draw(page, down);
  await expect.poll(async () => (await paths(page)).length).toBe(2);
  expect(await undos(page)).toBe(before + 1);
  const [line, cut] = await paths(page);
  expect(line.path).toHaveLength(2);
  expect(cut.path).toHaveLength(2);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(1);

  // Only the line, once it is selected.
  await call(page, 'select', { photoId: null, id: line.id, same: null });
  await expect(page.locator(`[data-eraser-on="${line.id}"]`)).toBeAttached();
  await expect(ui(page).column).toContainText('On what is selected alone');
  await draw(page, down);
  await expect.poll(async () => (await paths(page))[0].path.length).toBe(2);
  expect(await paths(page)).toHaveLength(1);

  // Over another layer it does nothing, says so, and does it there if asked.
  await draw(
    page,
    along(20, (t) => [440 + 260 * t, 560]),
  );
  await page.getByRole('button', { name: 'Do it there' }).click();
  await expect.poll(async () => (await paths(page)).length).toBe(2);
});

test('rubbed, a line is smoother, and two ends are one line', async ({
  page,
}) => {
  await penOn(page, 'p');
  // A saw: many corners.
  for (let i = 0; i < 9; i++)
    await press(page, [200 + 40 * i, i % 2 ? 292 : 300]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  await page.keyboard.press('Shift+E');
  await way(page, 'smooth').click();
  await draw(
    page,
    along(30, (t) => [190 + 350 * t, 296]),
  );
  await expect
    .poll(async () => (await paths(page))[0].path[0].points.length)
    .toBeLessThan(9);

  await page.keyboard.press('p');
  await press(page, [600, 300]);
  await press(page, [800, 340]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(2);
  await page.keyboard.press('Shift+E');
  await way(page, 'join').click();
  await draw(
    page,
    along(10, (t) => [520 + 80 * t, 300]),
  );
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  expect((await paths(page))[0].path).toHaveLength(1);
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => (await paths(page)).length).toBe(2);
});
