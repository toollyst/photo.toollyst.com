import type { Page } from '@playwright/test';
import { addLayer, call, start } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import type { XY } from '../selection/area-draw';
import {
  type Drawn,
  drag,
  editing,
  type Handled,
  MOD,
  paths,
  penOn,
  press,
  redo,
  scaleOf,
  spot,
  undo,
  waiting,
} from './pen';

/*
 * The pen, the curvature tool and a path's points by hand
 * (docs/build/items/S-50.md).
 */

const near = (point: Handled | undefined, [x, y]: XY, off = 0.5) => {
  expect(Math.hypot((point?.x ?? 1e9) - x, (point?.y ?? 1e9) - y)).toBeLessThan(
    off,
  );
};

const zoomIn = async (page: Page, times: number) => {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(`${MOD}+=`);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(80);
};

test('presses are corners, a drag a curve, and the first point closes it', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  await press(page, [300, 200]);
  await press(page, [600, 200]);
  await drag(page, [
    [700, 400],
    [700, 520],
  ]);
  expect(await waiting(page)).toBe(3);
  // Nothing is on the photo until it is ended.
  expect(await paths(page)).toHaveLength(0);
  await page.mouse.move(...(await spot(page, [302, 201])));
  await expect(page.locator('[data-pen-hint="close"]')).toBeAttached();
  await press(page, [300, 200]);
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [{ path }] = await paths(page);
  expect(path).toHaveLength(1);
  expect(path[0].closed).toBe(true);
  const [a, b, c] = path[0].points;
  near(a, [300, 200]);
  near(b, [600, 200]);
  near(c, [700, 400]);
  near(c.out, [700, 520]);
  near(c.in, [700, 280]);
  expect(a.in ?? a.out ?? b.in ?? b.out).toBeUndefined();
  expect(await waiting(page)).toBe(0);
});

test('each point is one undo, and the undo after it is ended gives it back to go on with', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  const before = await undos(page);
  for (const at of [
    [200, 200],
    [400, 300],
    [600, 200],
  ] satisfies XY[]) {
    await press(page, at);
  }
  await undo(page);
  expect(await waiting(page)).toBe(2);
  await redo(page);
  expect(await waiting(page)).toBe(3);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  expect((await paths(page))[0].path[0].closed).toBe(false);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(0);
  expect(await waiting(page)).toBe(3);
  await press(page, [800, 300]);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await paths(page))[0]?.path[0].points.length)
    .toBe(4);
  // Dropped with Escape, it is given back too.
  await press(page, [100, 700]);
  await press(page, [200, 700]);
  await page.keyboard.press('Escape');
  expect(await waiting(page)).toBe(0);
  await undo(page);
  expect(await waiting(page)).toBe(2);
});

test('⇧ keeps to eight ways, ⌥ breaks a handle, Space moves the point, ⌘ edits what is drawn', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  await press(page, [200, 400]);
  await page.keyboard.down('Shift');
  await press(page, [500, 415]);
  await page.keyboard.up('Shift');
  // A handle pulled out, its other side left as ⌥ is held.
  await page.mouse.move(...(await spot(page, [700, 400])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [800, 400])), { steps: 4 });
  await page.keyboard.down('Alt');
  await page.mouse.move(...(await spot(page, [700, 550])), { steps: 4 });
  await page.keyboard.up('Alt');
  await page.mouse.up();
  // The point goes with the hand while Space is held.
  await page.mouse.move(...(await spot(page, [900, 300])));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, [950, 300])), { steps: 4 });
  await page.keyboard.down(' ');
  await page.mouse.move(...(await spot(page, [950, 200])), { steps: 4 });
  await page.keyboard.up(' ');
  await page.mouse.move(...(await spot(page, [1000, 200])), { steps: 4 });
  await page.mouse.up();
  await page.keyboard.down(MOD);
  await drag(page, [
    [200, 400],
    [180, 300],
  ]);
  await page.keyboard.up(MOD);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [a, b, c, d] = (await paths(page))[0].path[0].points;
  near(a, [180, 300], 1);
  expect(b.y).toBeCloseTo(400, 0);
  near(c, [700, 400]);
  near(c.in, [600, 400], 1);
  near(c.out, [700, 550], 1);
  near(d, [900, 200], 1);
  near(d.out, [1000, 200], 1);
  near(d.in, [800, 200], 1);
});

test('the end of a path goes on where it left off, the same layer with its look, and closes', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  await press(page, [300, 300]);
  await press(page, [600, 300]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [{ id }] = await paths(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: id,
    values: null,
    props: { 'layer.stroke': '#aa3355', 'layer.strokeWidth': 2 },
  });
  await page.mouse.move(...(await spot(page, [600, 300])));
  await expect(page.locator('[data-pen-hint="goOn"]')).toBeAttached();
  await press(page, [600, 300]);
  await press(page, [600, 600]);
  await press(page, [300, 300]);
  await expect
    .poll(async () => (await paths(page))[0].path[0].closed)
    .toBe(true);
  const all = await paths(page);
  expect(all).toHaveLength(1);
  expect(all[0].id).toBe(id);
  expect(all[0].values).toMatchObject({ stroke: '#aa3355', strokeWidth: 2 });
  expect(all[0].path[0].points).toHaveLength(3);
  near(all[0].path[0].points[2], [600, 600]);
  // What the pen gave back, open again, in one undo.
  await undo(page);
  await expect
    .poll(async () => (await paths(page))[0].path[0].closed)
    .toBe(false);
  expect(await waiting(page)).toBe(3);
  await redo(page);
  await expect
    .poll(async () => (await paths(page))[0].path[0].closed)
    .toBe(true);
  expect(await waiting(page)).toBe(0);
});

test('⌫ takes back the last point drawn, and ⌘ edits the path selected with the pen in hand', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  await press(page, [300, 300]);
  await press(page, [600, 300]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  // Another begun: ⌫ is of its points, not of the path selected.
  await press(page, [300, 600]);
  await press(page, [500, 700]);
  await page.keyboard.press('Backspace');
  expect(await waiting(page)).toBe(1);
  // Near the other path's end, it is that end.
  const near6 = 4 / (await scaleOf(page));
  await press(page, [600 + near6, 300]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(2);
  near((await paths(page))[1].path[0].points[1], [600, 300], 0.1);
  await page.keyboard.down(MOD);
  await drag(page, [
    [300, 600],
    [200, 650],
  ]);
  await page.keyboard.up(MOD);
  await expect
    .poll(async () => Math.round((await paths(page))[1].path[0].points[0].x))
    .toBe(200);
  expect(await waiting(page)).toBe(0);
});

test('a point is where it was pressed, zoomed in, on a turned layer and on a cropped photo', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  await addLayer(page, 'layer:crop', {
    area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
  });
  await settle(page);
  const size: XY = [600, 400];
  await page.keyboard.press('p');
  await press(page, [100, 100], size);
  await press(page, [500, 130], size);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page, size)).length).toBe(1);
  const [{ id }] = await paths(page, size);
  let [{ path }] = await paths(page, size);
  near(path[0].points[0], [100, 100]);
  near(path[0].points[1], [500, 130]);
  // Turned, and gone on with at 300% or so.
  await call(page, 'set_values', {
    photoId: null,
    stepId: id,
    values: null,
    props: {
      'layer.placement': {
        x: 0.2,
        y: 0.4,
        width: 0.6,
        height: 0.1,
        rotation: 17.33,
      },
    },
  });
  await settle(page);
  [{ path }] = await paths(page, size);
  const [first, last] = path[0].points;
  await zoomIn(page, 2);
  await press(page, [last.x, last.y], size);
  await press(page, [last.x - 40, last.y - 60], size);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await paths(page, size))[0].path[0].points.length)
    .toBe(3);
  [{ path }] = await paths(page, size);
  near(path[0].points[0], [first.x, first.y]);
  near(path[0].points[1], [last.x, last.y]);
  near(path[0].points[2], [last.x - 40, last.y - 60]);
});

test('the curvature tool goes smoothly through what is pressed, a corner where it is pressed twice', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'Shift+P');
  for (const at of [
    [300, 400],
    [500, 250],
    [700, 400],
    [900, 250],
  ] satisfies XY[]) {
    await press(page, at);
    await page.waitForTimeout(30);
  }
  await page.mouse.dblclick(...(await spot(page, [700, 400])));
  // One moved after it was put.
  await drag(page, [
    [900, 250],
    [900, 300],
  ]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [a, b, c, d] = (await paths(page))[0].path[0].points;
  near(a, [300, 400]);
  near(b, [500, 250]);
  near(d, [900, 300]);
  // Level through the top, broken at the corner.
  expect(b.in && b.out).toBeTruthy();
  expect(b.in?.y).toBeCloseTo(b.out?.y ?? 0, 0);
  expect(c.in ?? c.out).toBeUndefined();
});

test('points are picked, moved together, added, bent, made corners and taken away', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  for (const at of [
    [300, 200],
    [600, 200],
    [600, 500],
    [300, 500],
    [300, 200],
  ] satisfies XY[]) {
    await press(page, at);
  }
  await page.keyboard.press('a');
  const points = editing(page);
  await expect.poll(points.count).toBe(4);
  const read = async () => (await paths(page))[0].path[0].points;

  // Two gone round, dragged as one.
  await drag(page, [
    [250, 150],
    [650, 250],
  ]);
  expect(await points.picked()).toBe(2);
  const before = await undos(page);
  await drag(page, [
    [600, 200],
    [600, 150],
  ]);
  expect(await undos(page)).toBe(before + 1);
  near((await read())[0], [300, 150]);
  near((await read())[1], [600, 150]);
  near((await read())[2], [600, 500]);

  // A press on the line puts a point there; a drag of it bends it.
  await press(page, [450, 500]);
  await expect.poll(points.count).toBe(5);
  expect(await points.picked()).toBe(1);
  near((await read())[3], [450, 500]);
  await drag(page, [
    [600, 325],
    [700, 325],
  ]);
  const bent = await read();
  expect(bent).toHaveLength(5);
  expect(bent[1].out?.x).toBeGreaterThan(700);
  expect(bent[2].in?.x).toBeGreaterThan(700);

  // ⌥ makes a corner smooth, and again a corner.
  await page.keyboard.down('Alt');
  await press(page, [450, 500]);
  await page.keyboard.up('Alt');
  await expect.poll(async () => !!(await read())[3].out).toBe(true);

  // The arrows move what is picked, ⌫ takes it away, never the layer.
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await read())[3].y).toBeGreaterThan(500.9);
  await page.keyboard.press('Backspace');
  await expect.poll(points.count).toBe(4);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(100);
  expect(await paths(page)).toHaveLength(1);

  // All of them, and let go.
  await page.keyboard.press(`${MOD}+a`);
  await expect.poll(points.picked).toBe(4);
  await page.keyboard.press('Escape');
  expect(await points.picked()).toBe(0);
  expect(await points.count()).toBe(4);
});

test('a path is cut, joined and its points put on a line by the buttons', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  for (const at of [
    [200, 300],
    [400, 200],
    [600, 320],
    [800, 240],
  ] satisfies XY[]) {
    await press(page, at);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('a');
  const deed = (name: string) =>
    ui(page).column.locator(`[data-point-deed="${name}"]`);
  await expect(deed('cut')).toBeDisabled();
  await press(page, [400, 200]);
  await deed('cut').click();
  await expect.poll(async () => (await paths(page))[0].path.length).toBe(2);
  // The two ends that meet there, picked together, are one point again.
  await drag(page, [
    [380, 180],
    [420, 220],
  ]);
  await expect.poll(editing(page).picked).toBe(2);
  await deed('join').click();
  await expect.poll(async () => (await paths(page))[0].path.length).toBe(1);
  expect((await paths(page))[0].path[0].points).toHaveLength(4);
  await page.keyboard.press(`${MOD}+a`);
  await deed('level').click();
  await expect
    .poll(async () =>
      (await paths(page))[0].path[0].points.map(({ y }) => Math.round(y)),
    )
    .toEqual([265, 265, 265, 265]);
});

test('a shape pressed twice shows its points, and becomes a path as one is moved, in one undo', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#cfc7ff',
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  });
  await settle(page);
  await page.mouse.dblclick(...(await spot(page, [600, 400])));
  await expect.poll(editing(page).count).toBe(4);
  const before = await undos(page);
  await drag(page, [
    [300, 200],
    [200, 100],
  ]);
  const [{ path, values }] = await paths(page);
  near(path[0].points[0], [200, 100]);
  near(path[0].points[2], [900, 600]);
  expect(values.fill).toBe('#cfc7ff');
  expect(await undos(page)).toBe(before + 1);
  expect(await editing(page).picked()).toBe(1);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(0);
});

test('a line is drawn and its points edited without a mouse', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  const key = page.keyboard;
  await key.press('Enter');
  await key.press('Enter');
  for (let i = 0; i < 5; i++) await key.press('Shift+ArrowRight');
  await key.press('Enter');
  for (let i = 0; i < 5; i++) await key.press('Shift+ArrowDown');
  await key.press('Enter');
  expect(await waiting(page)).toBe(3);
  await key.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  await key.press('a');
  await key.press('.');
  await key.press('.');
  const read = async () => (await paths(page))[0].path[0].points;
  const was = (await read())[1];
  await key.press('Shift+ArrowUp');
  await expect.poll(async () => (await read())[1].y).toBeLessThan(was.y - 5);
  await key.press('Enter');
  await expect.poll(async () => !!(await read())[1].in).toBe(true);
  await key.press('Delete');
  await expect.poll(async () => (await read()).length).toBe(2);
});

/** An "R" with its hole: straight sides, round ones, and points where they meet. */
const LETTER: Drawn = [
  {
    closed: true,
    points: [
      { x: 400, y: 640 },
      { x: 400, y: 160 },
      { x: 620, y: 160, out: { x: 760, y: 160 } },
      { x: 780, y: 300, in: { x: 780, y: 200 }, out: { x: 780, y: 380 } },
      { x: 660, y: 436, in: { x: 740, y: 426 } },
      { x: 800, y: 640 },
      { x: 690, y: 640 },
      { x: 560, y: 444 },
      { x: 500, y: 444 },
      { x: 500, y: 640 },
    ],
  },
  {
    closed: true,
    points: [
      { x: 500, y: 250 },
      { x: 600, y: 250, out: { x: 660, y: 250 } },
      { x: 680, y: 302, in: { x: 680, y: 268 }, out: { x: 680, y: 336 } },
      { x: 600, y: 356, in: { x: 660, y: 356 } },
      { x: 500, y: 356 },
    ],
  },
];

/** Places along a path, close together. */
const along = (path: Drawn): XY[] =>
  path.flatMap(({ points }) =>
    points.flatMap((from, i) => {
      const to = points[(i + 1) % points.length];
      const [b, c] = [from.out ?? from, to.in ?? to];
      return Array.from({ length: 60 }, (_, k): XY => {
        const t = k / 60;
        const u = 1 - t;
        const at = (axis: 'x' | 'y') =>
          u ** 3 * from[axis] +
          3 * u * u * t * b[axis] +
          3 * u * t * t * c[axis] +
          t ** 3 * to[axis];
        return [at('x'), at('y')];
      });
    }),
  );

/** How far a place is from a straight stretch. */
function toLine([x, y]: XY, [ax, ay]: XY, [bx, by]: XY) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long
    ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long))
    : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

test('a letter is traced by hand, no further off than a pixel of the screen', async ({
  page,
}) => {
  await start(page);
  await penOn(page, 'p');
  // As a mouse goes: whole px of the screen.
  const whole = async (at: XY): Promise<XY> => {
    const [x, y] = await spot(page, at);
    return [Math.round(x), Math.round(y)];
  };
  const mirror = (of: Handled, hand: { x: number; y: number }): XY => [
    2 * of.x - hand.x,
    2 * of.y - hand.y,
  ];
  for (const { points } of LETTER) {
    for (const point of [...points, points[0]]) {
      await page.mouse.move(...(await whole([point.x, point.y])));
      await page.mouse.down();
      const { in: into, out } = point;
      if (into) {
        await page.mouse.move(...(await whole(mirror(point, into))), {
          steps: 3,
        });
      }
      if (into && !out) {
        // Its way out is taken back: pressed again.
        await page.mouse.up();
        await page.mouse.move(...(await whole([point.x, point.y])));
        await page.mouse.down();
      } else if (out) {
        await page.keyboard.down('Alt');
        await page.mouse.move(...(await whole([out.x, out.y])), { steps: 3 });
        await page.keyboard.up('Alt');
      }
      await page.mouse.up();
    }
  }
  await expect.poll(async () => (await paths(page)).length).toBe(2);
  const traced = (await paths(page)).flatMap(({ path }) => path);
  const scale = await scaleOf(page);
  const lines = traced.map((subpath) => along([subpath]));
  const off = along(LETTER).map((at) =>
    Math.min(
      ...lines.flatMap((line) =>
        line.map((from, i) => toLine(at, from, line[(i + 1) % line.length])),
      ),
    ),
  );
  expect(Math.max(...off) * scale).toBeLessThan(1);
});
