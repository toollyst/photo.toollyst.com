import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import {
  drawn,
  openWall,
  retouched,
  setLine,
  shownAt,
  stroke,
  WALL,
  wallAt,
} from '../retouch/retouch';
import { boxAt, put } from '../screens/column';
import { onScreen } from '../selection/area-draw';
import { takeBrush } from './brush';

/* A color taken of the photo with the brush in hand, and a line drawn with a picture (docs/build/items/S-74.md). */

test('⌥ takes the color under the brush, one just painted too', async ({
  page,
}) => {
  await openWall(page);
  await takeBrush(page);
  await setLine(page, 'Brush size', 60);
  await setLine(page, 'Steady hand', 0);
  const at = [700, 200] as const;
  await page.keyboard.down('Alt');
  await page.mouse.move(...(await onScreen(page, WALL, [...at])));
  await expect(page.locator('[data-picks-color]')).toHaveCSS('opacity', '1');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(page.locator('[data-picks-color]')).toHaveCSS('opacity', '0');
  expect(await retouched(page)).toHaveLength(0);
  await stroke(page, WALL, [
    [200, 450],
    [400, 450],
  ]);
  await drawn(page);
  const { color } = (await retouched(page))[0].strokes[0] as unknown as {
    color: string;
  };
  const taken = [1, 3, 5].map((i) =>
    Number.parseInt(color.slice(i, i + 2), 16),
  );
  for (const [i, value] of wallAt(...at).entries()) {
    expect(Math.abs(taken[i] - value)).toBeLessThanOrEqual(3);
  }
});

test('an outline is drawn with a layer of the photo, which is hidden where it was', async ({
  page,
}) => {
  await openWall(page);
  const leaf = await put(page, 'layer:shape', {
    ...boxAt(0.05, 0.05),
    shape: 'ellipse',
    fill: '#ff0000',
  });
  const { stepId } = await put(page, 'layer:shape', {
    placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    shape: 'rect',
    fill: 'transparent',
    stroke: '#00ff00',
    strokeWidth: 6,
  });
  await drawn(page);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  const { column } = ui(page);
  const brush = column.locator('[data-line-brush]');
  await brush.scrollIntoViewIfNeeded();
  await brush.getByRole('combobox', { name: 'Drawn with' }).click();
  await page.getByRole('option', { name: 'Scatter' }).click();
  await brush.locator('[data-art-at="brushArt"]').click();
  await page.getByRole('menuitemradio').first().click();
  await drawn(page);
  const [top, side, inside] = await shownAt(page, WALL, [
    [350, 175],
    [640, 260],
    [450, 300],
  ]);
  // Red copies of it along the edge, none of the green line, nothing inside.
  for (const [r, g] of [top, side]) {
    expect(r).toBeGreaterThan(200);
    expect(g).toBeLessThan(60);
  }
  expect(inside[0]).toBeLessThan(180);
  const steps = (await call(page, 'get_photo', { photoId: null })) as {
    layers?: unknown;
  };
  expect(JSON.stringify(steps)).toContain('hidden');
  expect(leaf.layerId).toBeTruthy();
});
