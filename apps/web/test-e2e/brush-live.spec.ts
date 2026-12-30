import { chip, keepShown, liveLook, shownApart, takeBrush } from './brush';
import { call } from './engine/agent';
import { expect, test } from './fixtures';
import { drawn, openWall, retouched, setLine, stroke, WALL } from './retouch';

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
