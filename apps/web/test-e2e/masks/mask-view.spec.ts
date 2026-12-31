import { addLayer, call, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { blank, onScreen, type XY } from '../selection/area-draw';
import {
  openThings,
  paintedOn,
  paintedThere,
  THINGS_SIZE,
} from '../selection/find';
import { edgeThere, maskOf, selectArea } from '../selection/selection';
import {
  addPart,
  areaStage,
  brushShare,
  brushSize,
  maskInHand,
  maskOver,
  overAt,
  overThere,
  rested,
  rowMask,
  rub,
  screenAt,
  takeMask,
  way,
} from './mask';

/*
 * How the mask that is changed shows (docs/build/items/S-24.md): in a color
 * over the photo, by itself where that helps, or alone in black and white;
 * no part of the photo.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const SIZE = THINGS_SIZE;
const [W, H] = SIZE;

test('a correction is covered as it is painted, a picture only with O; dragging a value takes the cover away for that long', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await addLayer(page, 'layer:adjust', { exposure: 30 });
  await rested(page);
  await takeMask(page);
  // All of it would be covered: nothing is, until it is painted on.
  await expect(maskOver(page)).toHaveAttribute('data-mask-over', 'none');
  await brushSize(page, 60);
  await brushShare(page, 'Softness', 0);
  await rub(page, SIZE, [
    [150, 200],
    [250, 200],
  ]);
  await overThere(page);
  const at = [
    [200, 200],
    [200, 300],
  ] as const satisfies XY[];
  await expect
    .poll(async () => (await overAt(page, SIZE, at))?.map((rgba) => rgba[3]))
    .toEqual([128, 0]);
  // A value let go of: it stays away until the mask is changed again.
  const exposure = ui(page)
    .column.getByRole('group', { name: 'Exposure', exact: true })
    .getByRole('slider');
  const thumb = await exposure.boundingBox();
  if (!thumb) throw new Error('no exposure');
  const [x, y] = [thumb.x + thumb.width / 2, thumb.y + thumb.height / 2];
  const drag = async (during: () => Promise<void>) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y, { steps: 4 });
    await during();
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
  };
  const away = () =>
    expect(maskOver(page)).toHaveAttribute('data-mask-over', 'none');
  await drag(away);
  await rested(page);
  await away();
  await rub(page, SIZE, [
    [150, 250],
    [250, 250],
  ]);
  await overThere(page);
  // Switched on, it is back by itself.
  await page.keyboard.press('o');
  await away();
  await page.keyboard.press('o');
  await overThere(page);
  await drag(away);
  await overThere(page);
  // Off, it stays off as it is painted.
  await page.keyboard.press('o');
  await away();
  await rub(page, SIZE, [
    [150, 300],
    [250, 300],
  ]);
  await rested(page);
  await away();
});

test('what a picture’s mask hides shows under the cover with O: painted on at once, and not drawn again for a stroke', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#ffffff');
  await addLayer(page, 'layer:fill', {
    color: '#0000ff',
    mask: 'rect',
    maskArea: { x: 0, y: 0, width: 0.5, height: 1 },
  });
  await rested(page);
  await takeMask(page);
  await brushSize(page, 60);
  await brushShare(page, 'Softness', 0);
  // Looked at as it comes out: no color over it.
  await expect(maskOver(page)).toHaveAttribute('data-mask-over', 'none');
  await page.keyboard.press('o');
  await overThere(page);
  const ground = page.locator('[data-mask-ground]:not([inert] *)');
  await expect(ground).toHaveAttribute('data-mask-ground', '1');
  const [there, hidden] = await screenAt(page, SIZE, [
    [150, 200],
    [450, 200],
  ]);
  expect(there).toEqual([0, 0, 255]);
  // The blue that isn't there, under the color: neither white nor green alone.
  expect(hidden[2]).toBeGreaterThan(90);
  expect(hidden[0]).toBeLessThan(90);
  await way(page, 'show').click();
  for (const y of [100, 200, 300]) {
    await rub(page, SIZE, [
      [430, y],
      [470, y],
    ]);
    await expect
      .poll(async () => (await screenAt(page, SIZE, [[450, y]]))[0])
      .toEqual([0, 0, 255]);
    await expect(ground).toHaveAttribute('data-mask-ground', '1');
  }
  await rested(page);
  await expect(ground).toHaveAttribute('data-mask-ground', '1');
  await page.keyboard.press('o');
  await expect(ground).toHaveCount(0);
});

test('a cutout shows what it cut away under the cover by itself, on the photo as it was', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  const [before] = await screenAt(page, SIZE, [[440, 280]]);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:cutout',
    values: null,
    layerId: null,
  });
  await rested(page);
  const [cut] = await screenAt(page, SIZE, [[440, 280]]);
  await rowMask(page, /^Mask of/).click();
  await overThere(page);
  const [covered, kept] = await screenAt(page, SIZE, [
    [440, 280],
    [80, 100],
  ]);
  expect(kept).toEqual([200, 30, 30]);
  for (const other of [before, cut]) expect(covered).not.toEqual(other);
  // Half of the ball's blue, half of the cover.
  expect(Math.abs(covered[2] - before[2] / 2)).toBeLessThan(60);
});

test('alone it is black and white, as the selection it makes; another thing taken, it is over', async ({
  page,
}) => {
  await start(page);
  await blank(page, W, H, '#808080');
  await addLayer(page, 'layer:adjust', { exposure: 30 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'radial');
  await rested(page);
  await rowMask(page, /^Mask of/).click({ modifiers: ['Alt'] });
  await expect(maskOver(page)).toHaveAttribute('data-as', 'mask');
  await overThere(page);
  const spots: XY[] = [
    [300, 200],
    [200, 200],
    [180, 160],
    [160, 200],
    [20, 20],
  ];
  const shown = await overAt(page, SIZE, spots);
  await maskInHand(page).locator('[data-mask-select]').click();
  await expect.poll(async () => (await maskOf(page))?.between).toBeTruthy();
  const { values = [] } = (await maskOf(page, spots)) ?? {};
  expect(values.length).toBe(spots.length);
  for (const [i, value] of values.entries()) {
    const [r, g, b, a] = shown?.[i] ?? [];
    expect([r, g, a]).toEqual([r, r, 255]);
    expect(b).toBe(r);
    expect(Math.abs(r - value), `${spots[i]}`).toBeLessThanOrEqual(1);
  }
  await maskInHand(page).locator('[data-mask-alone]').click();
  await expect(maskOver(page)).not.toHaveAttribute('data-as', 'mask');
  await maskInHand(page).locator('[data-mask-alone]').click();
  await overThere(page);
  await page.keyboard.press('Escape');
  await expect(maskInHand(page)).toHaveCount(0);
  await expect(maskOver(page)).toHaveCount(0);
});

test('⇧O goes to the next color: what a press would select and the edge’s view have it too', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:adjust', { exposure: 30 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'subject');
  await rested(page);
  await overThere(page);
  const color = async () => (await overAt(page, SIZE, [[80, 100]]))?.[0] ?? [];
  const green = await color();
  expect(green[1]).toBeGreaterThan(green[0]);
  expect(green[1]).toBeGreaterThan(green[2]);
  await page.keyboard.press('Shift+O');
  await expect
    .poll(async () => {
      const [r, g, b] = await color();
      return r > 200 && b > 200 && g < 100;
    })
    .toBe(true);
  await expect(maskInHand(page).locator('[data-cover-color]')).toHaveAttribute(
    'data-cover-color',
    'magenta',
  );
  await page.keyboard.press('Escape');
  await expect(areaStage(page)).toHaveCount(0);
  // What a press would select.
  await page.keyboard.press('m');
  await ui(page).column.locator('[data-area-tool="select-object"]').click();
  await page.mouse.move(...(await onScreen(page, SIZE, [440, 280])));
  await paintedThere(page);
  const painted = await paintedOn(page).evaluate(
    (box) => getComputedStyle(box).color,
  );
  await page.keyboard.press('Escape');
  await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.4, 0.4] });
  await edgeThere(page);
  await ui(page)
    .column.getByRole('button', { name: 'Refine', exact: true })
    .click();
  await ui(page).column.locator('[data-look="cover"]').click();
  const view = page.locator('[data-stage] [data-refined-view]:not([inert] *)');
  await expect(view).toHaveAttribute('data-refined-view', 'there');
  expect(await view.evaluate((box) => getComputedStyle(box).color)).toBe(
    painted,
  );
  const magenta = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--cover-magenta)';
    const said = getComputedStyle(probe).color;
    probe.remove();
    return said;
  });
  expect(painted).toBe(magenta);
});
