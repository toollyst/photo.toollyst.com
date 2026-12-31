import { call } from '../engine/agent';
import { savedProject } from '../engine/models/kept';
import { expect, openWithPicker, test, ui } from '../fixtures';
import {
  drawn,
  openWall,
  retouched,
  type Stroked,
  setLine,
  stroke,
  WALL,
} from '../retouch/retouch';
import { onScreen } from '../selection/area-draw';
import { chip, keepShown, liveLook, shownApart, takeBrush } from './brush';

/*
 * The Brush under the hand: what it paints is seen as it is painted, and is
 * what the photo has once it is let go of (docs/build/items/S-74.md).
 */

const AROUND = [150, 100, 750, 500] as const;
const WAY = [
  [220, 200],
  [420, 360],
  [560, 220],
  [660, 400],
] as const;

/** Paints a way, and tells how the stage under the hand and after are apart. */
async function paintedAsShown(page: Parameters<typeof takeBrush>[0]) {
  await page.mouse.move(2, 2);
  await keepShown(page, 'before', WALL, AROUND);
  await stroke(
    page,
    WALL,
    WAY.map(([x, y]) => [x, y] as [number, number]),
    { hold: true, steps: 12 },
  );
  const look = await liveLook(page);
  // The ring of the brush is on the last of it: seen without.
  await page.addStyleTag({ content: '[data-brush-ring]{display:none}' });
  await page.waitForTimeout(200);
  await keepShown(page, 'live', WALL, AROUND);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await keepShown(page, 'let go', WALL, AROUND);
  await drawn(page);
  await keepShown(page, 'after', WALL, AROUND);
  return {
    look,
    painted: await shownApart(page, 'before', 'after'),
    live: await shownApart(page, 'live', 'after'),
    letGo: await shownApart(page, 'let go', 'after'),
  };
}

test('a stroke is seen as it is painted, and is what the photo has', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await setLine(page, 'Brush size', 50);
  await setLine(page, 'Steady hand', 0);
  const { look, painted, live, letGo } = await paintedAsShown(page);
  expect(look).toBe('paint');
  expect(painted.many).toBeGreaterThan(0.08);
  expect(live.many, JSON.stringify(live)).toBeLessThan(0.002);
  expect(live.mean).toBeLessThan(1);
  expect(letGo.many, JSON.stringify(letGo)).toBeLessThan(0.002);
  const [{ kind, strokes }] = await retouched(page);
  expect([kind, strokes.length]).toEqual(['paint', 1]);
  await page.screenshot({ path: 'test-results/brush.png' });
});

test('on a layer that is seen through, and taken away again, too', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await chip(page, 'Black').click();
  await setLine(page, 'Brush size', 90);
  await setLine(page, 'Steady hand', 0);
  await stroke(page, WALL, [
    [200, 300],
    [700, 300],
  ]);
  await drawn(page);
  const [{ id }] = await retouched(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: id,
    values: null,
    props: { 'layer.opacity': 60, 'layer.blend': 'multiply' },
  });
  await drawn(page);
  // Drawn beforehand, as the brush is in hand.
  await page.waitForTimeout(1500);
  const more = await paintedAsShown(page);
  expect(more.look).toBe('picture');
  expect(more.painted.many).toBeGreaterThan(0.05);
  expect(more.live.many, JSON.stringify(more.live)).toBeLessThan(0.004);

  await chip(page, 'Eraser').click();
  await page.waitForTimeout(1500);
  const less = await paintedAsShown(page);
  expect(less.look).toBe('picture');
  expect(less.painted.many).toBeGreaterThan(0.05);
  expect(less.live.many, JSON.stringify(less.live)).toBeLessThan(0.004);
});

test('a pen’s pressure and lean stay with its stroke, in a project opened again too', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  const { column } = ui(page);
  await column.locator('[data-brush-in-hand]').click();
  await column.locator('[data-brush="ours:pencil"]').click();
  await chip(page, 'Back to the brush').click();
  await setLine(page, 'Brush size', 40);
  await setLine(page, 'Steady hand', 0);
  const device = await page.context().newCDPSession(page);
  const pen = async (type: string, at: [number, number], force: number) => {
    const [x, y] = await onScreen(page, WALL, at);
    await device.send('Input.dispatchMouseEvent', {
      type: type as 'mouseMoved',
      x,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      force,
      tiltX: 50,
      tiltY: 0,
      pointerType: 'pen',
    });
  };
  await pen('mousePressed', [200, 450], 0.1);
  for (let i = 1; i <= 30; i++) {
    await pen('mouseMoved', [200 + i * 15, 450], 0.1 + i * 0.03);
  }
  expect(await liveLook(page)).toBe('paint');
  await pen('mouseReleased', [650, 450], 0);
  await drawn(page);
  const [{ strokes }] = await retouched(page);
  const [made] = strokes as (Stroked & { tilt?: number[] })[];
  expect(made.pressure).toHaveLength(made.points.length / 2);
  expect(made.pressure?.at(-1) ?? 0).toBeGreaterThan(0.9);
  expect(made.tilt).toHaveLength(made.points.length);
  // It leans to the right, by 50 of 90°.
  expect(made.tilt?.[0]).toBeCloseTo(50 / 90, 1);
  expect(made.tilt?.[1]).toBeCloseTo(0, 2);

  const project = await savedProject(page);
  await page.reload();
  await page.goto('/');
  await openWithPicker(page, [project], undefined, { opens: 1 });
  await drawn(page);
  expect((await retouched(page))[0].strokes).toEqual(strokes);
});

test('how pressing is felt is changed on a curve, for every brush, and stays', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await chip(page, 'Change this brush').click();
  const { column } = ui(page);
  await column
    .locator('[data-brush-fold="pen"]')
    .getByRole('button')
    .first()
    .click();
  const curve = column.locator('[data-pen-curve] fieldset');
  await curve.scrollIntoViewIfNeeded();
  const box = await curve.boundingBox();
  if (!box) throw new Error('no curve');
  // The middle, lifted: half as hard is felt as much harder.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.1, {
    steps: 6,
  });
  await page.mouse.up();
  await page.screenshot({ path: 'test-results/pen-curve.png' });

  await openWall(page);
  await takeBrush(page);
  const device = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ['mousePressed', 300],
    ['mouseMoved', 400],
    ['mouseMoved', 500],
    ['mouseReleased', 500],
  ] as const) {
    const [left, top] = await onScreen(page, WALL, [x, 450]);
    await device.send('Input.dispatchMouseEvent', {
      type,
      x: left,
      y: top,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      force: 0.5,
      pointerType: 'pen',
    });
  }
  await drawn(page);
  const [{ strokes }] = await retouched(page);
  for (const pressed of strokes[0].pressure ?? []) {
    expect(pressed).toBeGreaterThan(0.8);
  }
  expect(strokes[0].pressure?.length).toBeGreaterThan(1);
});
