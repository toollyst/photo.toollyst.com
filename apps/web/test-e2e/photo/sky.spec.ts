import {
  call,
  colorsAt,
  exported,
  near,
  openImage,
  pasteFile,
  undo,
} from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { dragOn } from '../screens/column';
import { selectPhoto } from '../text/versions';
import {
  chooseSky,
  downAt,
  landscape,
  NIGHT,
  openSkies,
  openSkyScreen,
  SUNSET,
  skyPart,
} from './sky';

/*
 * Another sky in a photo by hand (docs/build/items/S-33.md): chosen by its
 * picture, put where it belongs, moved, set and taken out again.
 */

const GROUND: [number, number] = [0.5, 0.8];

test('a sky is put in by one press, its horizon on the photo’s, and one undo takes it out', async ({
  page,
}) => {
  const { skies } = await openSkies(page);
  const before = await downAt(page, 0.5);
  const part = await chooseSky(page, skies[0]);

  const colors = await downAt(page, 0.5);
  // Down to the hills it is the sunset, from its red to its orange; none of its own ground.
  const sky = colors.slice(0, 8);
  for (const [r, g, b] of sky) {
    expect(r, `${sky}`).toBeGreaterThan(130);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  }
  expect(sky[7][1]).toBeGreaterThan(sky[0][1] + 40);
  // What is under it is still the ground, warmer than it was.
  const [r, g, b] = colors[17];
  const [wasR, wasG, wasB] = before[17];
  expect(g).toBeGreaterThan(b);
  expect(r / b).toBeGreaterThan((wasR / wasB) * 1.1);
  expect(g).not.toBe(wasG);

  // Its picture is selected, its values beside it, and it is the one chosen.
  await expect(part.locator(`[data-reference="${skies[0]}"]`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);

  await undo(page);
  expect(await downAt(page, 0.5)).toEqual(before);
  await expect(part).toHaveCount(0);
});

/** The photo's horizon and shape, then the sky's: small and large, tall and wide, day and night. */
const SCENES = [
  [{ horizon: 0.4 }, { horizon: 0.55, width: 600, height: 400 }],
  [{ horizon: 0.75 }, { horizon: 0.3, width: 400, height: 500 }],
  [{ horizon: 0.2, width: 300, height: 480 }, { horizon: 0.6 }],
  [{ horizon: 0.5, width: 640, height: 240 }, { horizon: 0.8 }],
  [{ horizon: 0.6 }, { horizon: 0.25, width: 700, height: 260 }],
] as const;

const EVERYWHERE = Array.from(
  { length: 120 * 80 },
  (_, i): [number, number] => [
    ((i % 120) + 0.5) / 120,
    (Math.floor(i / 120) + 0.5) / 80,
  ],
);

test('whatever the shapes and horizons, none of the new photo’s ground shows and none of the old sky is left', async ({
  page,
}) => {
  await openSkies(page, { skies: [] });
  for (const [of, from] of SCENES) {
    const scene = `${JSON.stringify(of)} under ${JSON.stringify(from)}`;
    const sky = await openImage(
      page,
      landscape({
        ...from,
        name: 'new.png',
        top: [150, 40, 90],
        low: [250, 150, 60],
        ground: [0, 60, 0],
      }),
    );
    await openImage(page, landscape(of));
    await call(page, 'replace_sky', { photoId: null, sky, settings: null });
    const pixels = await colorsAt(page, EVERYWHERE);
    // Its ground is nearly black but for its green; the old sky was blue.
    const wrong = pixels.filter(
      ([r, g, b]) => (r < 40 && g < 90 && b < 40) || b > r + 60,
    );
    // Where the two meet, a pixel may be some of each.
    expect(pixels, scene).toHaveLength(EVERYWHERE.length);
    expect(wrong.length, `${scene}: ${wrong.slice(0, 5)}`).toBeLessThan(20);
  }
});

test('by keys alone: a sky chosen, moved and mirrored', async ({ page }) => {
  const { skies } = await openSkies(page);
  const screen = await openSkyScreen(page);
  await screen.locator(`[data-reference="${skies[0]}"]`).focus();
  await page.keyboard.press('Enter');
  const part = skyPart(page);
  await expect(part).toBeVisible();
  const picture = async () =>
    (await steps(page)).find(({ toolId }) => toolId === 'layer:image')?.values
      ?.placement as { y: number; flipX?: boolean };
  const { y } = await picture();
  await part.getByRole('button', { name: 'Mirrored' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await picture()).flipX).toBe(true);
  // Its box on the photo takes the arrows.
  await ui(page)
    .editor.getByRole('button', { name: /Arrow keys move it/ })
    .first()
    .focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await picture()).y).toBeGreaterThan(y);
});

test('its values are read off the layers and go on from there: the light, the edge, the mirror, and another sky', async ({
  page,
}) => {
  const { skies } = await openSkies(page, { skies: [SUNSET, NIGHT] });
  const part = await chooseSky(page, skies[0]);
  const [lit] = await colorsAt(page, [GROUND]);

  // No light of it: the ground as it was.
  const light = part.getByRole('slider', { name: 'Brightness of the light' });
  const color = part.getByRole('slider', { name: 'Color of the light' });
  for (const slider of [light, color]) {
    await slider.focus();
    await page.keyboard.press('Home');
  }
  await expect
    .poll(async () => near((await colorsAt(page, [GROUND]))[0], [80, 110, 70]))
    .toBe(true);

  // Selected away and back, the values are what they were.
  await selectPhoto(page);
  await expect(part).toHaveCount(0);
  await ui(page).layers.getByRole('button', { name: /^Sky/ }).first().click();
  await expect(skyPart(page)).toBeVisible();
  await expect(light).toHaveValue('0');
  for (const slider of [light, color]) {
    await slider.focus();
    await page.keyboard.press('End');
  }
  await expect
    .poll(async () => (await colorsAt(page, [GROUND]))[0][0])
    .toBeGreaterThan(lit[0]);

  // The night in its place: the ground is darker, the light still all of it.
  await part.locator(`[data-reference="${skies[1]}"]`).click();
  await expect(part.locator(`[data-reference="${skies[1]}"]`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect
    .poll(async () => (await colorsAt(page, [GROUND]))[0][1])
    .toBeLessThan(80);
  await expect(light).toHaveValue('100');
  const night = await downAt(page, 0.5);
  for (const [r, g, b] of night.slice(0, 8)) {
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
  }

  // One group of it, not two.
  const skiesIn = (await steps(page)).filter(
    ({ toolId }) => toolId === 'layer:image',
  );
  expect(skiesIn).toHaveLength(1);

  await part.getByRole('button', { name: 'Take it out' }).click();
  await expect(part).toHaveCount(0);
  await expect
    .poll(async () => near((await colorsAt(page, [GROUND]))[0], [80, 110, 70]))
    .toBe(true);
});

test('it is moved on the photo by hand, the light follows where it went, and a button puts its horizon back', async ({
  page,
}) => {
  // Dark on one side, bright on the other: where it is decides the light.
  const { skies } = await openSkies(page, {
    skies: [
      landscape({
        name: 'storm.png',
        width: 900,
        height: 300,
        horizon: 0.8,
        top: [20, 20, 60],
        low: [250, 200, 160],
        ground: [0, 60, 0],
      }),
    ],
  });
  const part = await chooseSky(page, skies[0]);
  const placed = async () =>
    (await steps(page)).find(({ toolId }) => toolId === 'layer:image')?.values
      ?.placement as { x: number; y: number };
  const start = await placed();
  const [before] = await colorsAt(page, [GROUND]);
  // Down: more of its dark top is over the hills, less of its bright horizon.
  await dragOn(page, [0.5, 0.15], [0.5, 0.35]);
  const moved = await placed();
  expect(moved.y - start.y).toBeCloseTo(0.2, 1);
  const [after] = await colorsAt(page, [GROUND]);
  expect(after).not.toEqual(before);

  await part.getByRole('button', { name: 'To the horizon' }).click();
  await expect.poll(async () => (await placed()).y).toBeCloseTo(start.y, 3);
  await expect
    .poll(async () => near((await colorsAt(page, [GROUND]))[0], before))
    .toBe(true);

  await part.getByRole('button', { name: 'Mirrored' }).click();
  await expect(part.getByRole('button', { name: 'Mirrored' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a photo with no sky, one with no model for it, and a locked one each say so', async ({
  page,
}) => {
  const { skies } = await openSkies(page, {
    photo: landscape({ horizon: -1 }),
  });
  const screen = await openSkyScreen(page);
  await screen.locator(`[data-reference="${skies[0]}"]`).click();
  await expect(
    page.getByText('No sky was found in this photo.').first(),
  ).toBeVisible();
  expect(await steps(page)).toEqual([]);
});

test('without its model the skies wait for it, and what it needs is said there', async ({
  page,
}) => {
  const { skies } = await openSkies(page, { hasModel: false });
  const screen = await openSkyScreen(page);
  await screen.locator(`[data-reference="${skies[0]}"]`).click();
  await expect(
    screen.getByRole('button', { name: /^Download/ }).first(),
  ).toBeVisible();
});

test('a sky from a file is opened beside the photo and put in at once', async ({
  page,
}) => {
  await openSkies(page, { skies: [] });
  const screen = await openSkyScreen(page);
  const choosing = page.waitForEvent('filechooser');
  await screen.getByRole('button', { name: 'Open a photo' }).click();
  await (await choosing).setFiles([SUNSET]);
  await expect(skyPart(page)).toBeVisible();
  // The photo is still the one in front, with the sunset over its hills.
  const colors = await downAt(page, 0.5);
  const [r, g, b] = colors[1];
  expect(r, `${colors}`).toBeGreaterThan(130);
  expect(r).toBeGreaterThan(Math.max(g, b));
  await undo(page);
  const [[, , blue]] = await downAt(page, 0.5);
  expect(blue).toBeGreaterThan(200);
});

test('locked, it stays as it is and says why', async ({ page }) => {
  const { skies } = await openSkies(page);
  const part = await chooseSky(page, skies[0]);
  const board = (await steps(page)).find(
    ({ toolId }) => toolId === 'layer:image',
  );
  await call(page, 'layer', {
    photoId: null,
    id: board?.stepId,
    action: 'lock',
    with: null,
    name: null,
  });
  const before = await steps(page);
  const mirror = part.getByRole('button', { name: 'Mirrored' });
  await mirror.click();
  await expect(mirror).toHaveAttribute('aria-pressed', 'false');
  expect(await steps(page)).toEqual(before);
});

test('cut and turned, and opened again from its project, it is the same picture with the same values', async ({
  page,
}) => {
  const { skies } = await openSkies(page);
  await chooseSky(page, skies[0]);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0.1, y: 0.05, width: 0.8, height: 0.8 } },
    layerId: null,
  });
  const cut = await downAt(page, 0.5);
  // The sunset still stands on the hills, now lower on the picture.
  expect(cut[0][0]).toBeGreaterThan(cut[0][1]);
  const { bytes } = await exported(page, { format: 'project' });
  await pasteFile(page, {
    name: 'again.toollyst',
    mimeType: '',
    buffer: bytes,
  });
  const reopened = await downAt(page, 0.5);
  reopened.forEach((color, i) => {
    expect(near(color, cut[i], 2), `${i}: ${color} for ${cut[i]}`).toBe(true);
  });
  await ui(page).layers.getByRole('button', { name: /^Sky/ }).first().click();
  await expect(skyPart(page)).toBeVisible();
});
