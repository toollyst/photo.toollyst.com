import type { Page } from '@playwright/test';
import { withGraph } from '../canvas/graph';
import { boxAt, pick } from '../design/three-d';
import { addLayer, call, colorsAt, near, photos, start } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { rested, undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { addByTyping } from '../screens/add-sheet';
import { doWork } from '../selection/area-work';
import { paths, penOn, press, spot, undo } from './pen';

/*
 * By hand (docs/build/items/N-31.md): a piece of an ellipse, lines that
 * touch a curve, a selection's edge as a path, columns made of a picture, a
 * flame along a shape, and a DXF drawing.
 */

/** A circle 400 across in the middle of the 1200 × 800 canvas. */
const MIDDLE = [600, 400] as const;
const RADIUS = 200;
const circle = (page: Page) =>
  addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: boxAt(400, 200, 400, 400),
  });

const shapeNow = async (page: Page) => {
  await rested(page);
  return (
    (await retouched(page)).findLast(({ kind }) => kind === 'shape')?.values ??
    {}
  );
};
const grip = (page: Page, name: string) => page.getByRole('slider', { name });
/** A place on the circle, so many degrees round from the right. */
const round = (degrees: number, radius = RADIUS): [number, number] => {
  const turn = (degrees * Math.PI) / 180;
  return [
    MIDDLE[0] + Math.cos(turn) * radius,
    MIDDLE[1] - Math.sin(turn) * radius,
  ];
};
async function pull(page: Page, name: string, to: [number, number]) {
  const box = await grip(page, name).boundingBox();
  if (!box) throw new Error(`no ${name}`);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Round the edge, as a hand goes.
  await page.mouse.move(...(await spot(page, to)), { steps: 12 });
  await page.mouse.up();
}

test('a piece is cut from an ellipse by its edge, turned into the rest, and made whole by two presses', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  const { stepId } = await circle(page);
  await pick(page, stepId);
  await expect(grip(page, 'Cut a piece')).toHaveCount(1);
  const before = await undos(page);
  await pull(page, 'Cut a piece', round(60, 230));
  let values = await shapeNow(page);
  expect(Math.abs(Number(values.pieStart) - 60)).toBeLessThan(1);
  expect(values.pieEnd).toBe(360);
  expect(await undos(page)).toBe(before + 1);
  const at = ([x, y]: [number, number]): [number, number] => [
    x / 1200,
    y / 800,
  ];
  let [cut, left] = await colorsAt(page, [
    at(round(30, 100)),
    at(round(150, 100)),
  ]);
  expect(near(cut, [255, 0, 0])).toBe(false);
  expect(near(left, [255, 0, 0])).toBe(true);

  await pull(page, 'Where the piece ends', round(300, 180));
  values = await shapeNow(page);
  expect(Math.abs(Number(values.pieEnd) - 300)).toBeLessThan(1);

  await ui(page)
    .column.getByRole('button', { name: 'The other piece', exact: true })
    .click();
  values = await shapeNow(page);
  expect(Math.abs(Number(values.pieStart) - 300)).toBeLessThan(1);
  [cut, left] = await colorsAt(page, [at(round(30, 100)), at(round(150, 100))]);
  expect(near(cut, [255, 0, 0])).toBe(true);
  expect(near(left, [255, 0, 0])).toBe(false);

  const box = await grip(page, 'Where the piece begins').boundingBox();
  if (!box) throw new Error('no grip');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  values = await shapeNow(page);
  expect([values.pieStart, values.pieEnd]).toEqual([0, 360]);
  await expect(grip(page, 'Cut a piece')).toHaveCount(1);
});

test('the pen’s line lands where it touches a circle, or stands at a right angle to it', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  await circle(page);
  await page.keyboard.press('p');
  /** Degrees between a line's end and the radius there. */
  const angleAt = async () => {
    const drawn = await paths(page);
    const [from, to] = drawn[drawn.length - 1].path[0].points;
    const line = [to.x - from.x, to.y - from.y];
    const radius = [to.x - MIDDLE[0], to.y - MIDDLE[1]];
    const cos =
      (line[0] * radius[0] + line[1] * radius[1]) /
      (Math.hypot(...line) * Math.hypot(...radius));
    expect(Math.abs(Math.hypot(...radius) - RADIUS)).toBeLessThan(0.1);
    return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
  };
  // From 600 left of its middle, the line that touches it above does so here.
  const far = 560;
  const touch = round(180 - (Math.acos(RADIUS / far) * 180) / Math.PI);
  await press(page, [MIDDLE[0] - far, MIDDLE[1]]);
  await page.mouse.move(...(await spot(page, [touch[0] + 4, touch[1] - 3])), {
    steps: 5,
  });
  await expect(page.locator('[data-touch="tangent"]')).toBeVisible();
  await press(page, [touch[0] + 4, touch[1] - 3]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  expect(Math.abs((await angleAt()) - 90)).toBeLessThan(0.1);

  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  // Straight for its middle from up on the right.
  const out = round(37, 420);
  const foot = round(37);
  await press(page, out);
  await page.mouse.move(...(await spot(page, [foot[0] + 3, foot[1] + 4])), {
    steps: 5,
  });
  await expect(page.locator('[data-touch="square"]')).toBeVisible();
  await press(page, [foot[0] + 3, foot[1] + 4]);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await paths(page)).length).toBe(2);
  expect(Math.abs((await angleAt()) - 180)).toBeLessThan(0.1);
});

test('what is selected becomes a path by its button, in one undo', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  await call(page, 'select_area', {
    photoId: null,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
    how: 'replace',
    kind: 'ellipse',
    xy: [400 / 1200, 200 / 800, 400 / 1200, 400 / 800],
  });
  await settle(page);
  const before = await undos(page);
  await doWork(page, 'path');
  await expect.poll(async () => (await paths(page)).length).toBe(1);
  const [{ path }] = await paths(page);
  expect(path[0].closed).toBe(true);
  expect(path[0].points.length).toBeLessThanOrEqual(8);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(0);
});

test('a graph’s columns are made of a layer picked from a list, and plain again', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#ffaa00',
    placement: boxAt(20, 20, 100, 100),
  });
  await withGraph(page, {
    graph: 'column',
    data: '\tA\tB\nOne\t3\t5\nTwo\t4\t2',
  });
  const design = ui(page).column.locator('[data-column-design]');
  const graph = async () => {
    await rested(page);
    return (
      (await retouched(page)).find(({ kind }) => kind === 'graph')?.values ?? {}
    );
  };
  await design.locator('[data-art-at="design"]').click();
  await page.getByRole('menuitemradio').first().click();
  const picked = String((await graph()).design);
  expect(picked.length).toBeGreaterThan(5);
  await design.getByRole('button', { name: 'One for each series' }).click();
  await expect(design.locator('[data-art-at="design 1"]')).toBeVisible();
  expect(String((await graph()).design)).not.toBe(picked);
  await design.getByRole('button', { name: 'One for each series' }).click();
  expect((await graph()).design).toBe(picked);
  await undo(page);
  await undo(page);
  await undo(page);
  expect((await graph()).design ?? '').toBe('');
});

test('a flame added with a shape picked goes along its edge; a tree and a frame by their names', async ({
  page,
}) => {
  await start(page);
  await penOn(page, null);
  const { stepId } = await circle(page);
  await pick(page, stepId);
  await addByTyping(page, 'burning line');
  const flame = async () => {
    await rested(page);
    return (
      (await retouched(page)).find(({ kind }) => kind === 'flame')?.values ?? {}
    );
  };
  const { path: line } = await flame();
  const [{ closed, points }] = line as {
    closed: boolean;
    points: { x: number; y: number }[];
  }[];
  expect(closed).toBe(true);
  for (const { x, y } of points) {
    const away = Math.hypot(x * 1200 - MIDDLE[0], y * 800 - MIDDLE[1]);
    expect(Math.abs(away - RADIUS)).toBeLessThan(0.5);
  }
  await addByTyping(page, 'palm tree');
  await addByTyping(page, 'gilded frame');
  await rested(page);
  const kinds = (await retouched(page)).map(({ kind }) => kind);
  expect(kinds).toContain('tree');
  expect(kinds).toContain('picture-frame');
});

/** The open photo’s size. */
const frameNow = async (page: Page) => (await photos(page))[0];

/** A plate 100 × 50 with a hole, drawn in millimeters. */
const PLATE = [
  [0, 'SECTION'],
  [2, 'HEADER'],
  [9, '$ACADVER'],
  [1, 'AC1027'],
  [9, '$INSUNITS'],
  [70, 4],
  [0, 'ENDSEC'],
  [0, 'SECTION'],
  [2, 'ENTITIES'],
  [0, 'LWPOLYLINE'],
  [8, 'Plate'],
  [90, 4],
  [70, 1],
  [10, 0],
  [20, 0],
  [10, 100],
  [20, 0],
  [10, 100],
  [20, 50],
  [10, 0],
  [20, 50],
  [0, 'CIRCLE'],
  [8, 'Holes'],
  [10, 30],
  [20, 25],
  [40, 10],
  [0, 'ENDSEC'],
  [0, 'EOF'],
]
  .map(([code, value]) => `${code}\r\n${value}\r\n`)
  .join('');

test('a DXF drawing opens as layers in its own size; a DWG says what to do', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    {
      name: 'plate.dxf',
      mimeType: 'image/vnd.dxf',
      buffer: Buffer.from(PLATE),
    },
  ]);
  await settle(page);
  const drawn = (await retouched(page)).filter(({ kind }) =>
    ['path', 'shape'].includes(String(kind)),
  );
  expect(drawn).toHaveLength(2);
  // The plate’s 100 mm are 100 mm of the photo, as a ruler on it measures.
  const { layout } = await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  const ruler = layout as { ppi: number; units: string };
  expect(ruler.units).toBe('mm');
  const { width } = await frameNow(page);
  const [plate] = drawn
    .map(({ values }) => values.placement as { width: number; height: number })
    .sort((a, b) => b.width - a.width);
  expect(((plate.width * width) / ruler.ppi) * 25.4).toBeCloseTo(100, 1);

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('ControlOrMeta+o'),
  ]);
  await chooser.setFiles({
    name: 'plan.dwg',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('AC1027'),
  });
  await expect(
    page.getByText('A DWG file opens once it is saved as DXF', {
      exact: false,
    }),
  ).toBeVisible();

  // An agent brings the same file.
  const brought = await call(page, 'open_image', {
    name: 'plate.dxf',
    mimeType: 'image/vnd.dxf',
    data: Buffer.from(PLATE).toString('base64'),
    photoId: null,
  });
  await settle(page);
  const again = await call(page, 'get_photo', {
    photoId: brought.photoId,
    detail: null,
  });
  expect(again.layout).toMatchObject(ruler);
});
