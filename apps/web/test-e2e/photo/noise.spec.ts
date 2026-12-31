import type { Page } from '@playwright/test';
import {
  dragSlider,
  fill,
  numberOf,
  open,
  panelOf,
  pickAt,
  sliderOf,
  takeDropper,
  undoOnce,
} from '../color/develop';
import { longTasks, watchTasks } from '../color/lut';
import { call, colorsAt, type Point, photos } from '../engine/agent';
import { stepsOf, valuesOf } from '../engine/develop';
import {
  COPY_TILES,
  FULL_TILES,
  noiseModel,
  noisyPhoto,
  progressOf,
  type TileAsked,
} from '../engine/models/noise';
import { standInDownloads } from '../files/found-downloads';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  notBusy,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { addByTyping, openAdd } from '../screens/add-sheet';
import { openGroup } from '../screens/column';
import {
  add,
  aiNoise,
  at100,
  goTo100,
  keepStage,
  offBy,
  pan,
  photoBox,
  pill,
  shownPart,
} from './detail';

/*
 * AI noise reduction in the develop panel (docs/build/items/S-14.md): turned
 * on by its switch, its model got first when it isn't here; at work it
 * locks nothing, does what is seen first, says how far it is off the photo,
 * and stops at once. The model is a stand-in that answers when told.
 */

const idle = (page: Page) =>
  notBusy(page, {
    timeout: 120_000,
  });

const idOf = async (page: Page) => (await photos(page))[0].photoId;

const noise = (page: Page) =>
  panelOf(page).getByRole('region', { name: 'Noise', exact: true });

/** Whether a tile of 512 px on 24 MP lies over the part shown. */
const over = (
  part: Awaited<ReturnType<typeof shownPart>>,
  { x, y }: TileAsked,
) =>
  Math.abs(x - (part.left + part.right) / 2) <=
    (part.right - part.left) / 2 + 0.046 &&
  Math.abs(y - (part.top + part.bottom) / 2) <=
    (part.bottom - part.top) / 2 + 0.068;

const PLACES: Point[] = [0.1, 0.4, 0.7, 0.93].flatMap((x): Point[] => [
  [x, 0.25],
  [x, 0.8],
]);

test.describe('its model', () => {
  test('nothing is got or run until it is turned on; then how large it is, and it goes on once it is here', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const model = await noiseModel(page, { kept: false });
    const { asked, come } = await standInDownloads(page, ['denoise']);
    await page.goto('/');
    await open(page, noisyPhoto(1200, 800));
    await openGroup(page, 'Noise');
    // Its tile in the Add sheet either: an icon, with no picture to draw.
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Adjustments' }).click();
    await expect(
      sheet.getByRole('button', { name: 'AI noise reduction' }),
    ).toBeAttached();
    await page.keyboard.press('Escape');
    expect(await asked()).toBe(0);

    await aiNoise(page).click();
    const card = noise(page).locator('[data-models-card]');
    await expect(card).toContainText(/\d+(\.\d+)?\sMB/);
    expect(await asked()).toBe(0);
    expect(await stepsOf(page)).toEqual([]);
    // Pressed again, or closed: as if it had not been.
    await aiNoise(page).click();
    await expect(card).toHaveCount(0);
    await expect(aiNoise(page)).not.toBeChecked();

    await aiNoise(page).click();
    await card.getByRole('button', { name: 'Download' }).click();
    await come(0.4);
    await expect(card.getByRole('progressbar')).toBeVisible();
    await card.getByRole('button', { name: 'Stop' }).click();
    await expect(aiNoise(page)).not.toBeChecked();
    expect(await stepsOf(page)).toEqual([]);

    await aiNoise(page).click();
    await card.getByRole('button', { name: /Download|Try again/ }).click();
    await come(1);
    await expect
      .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId), {
        timeout: 20_000,
      })
      .toEqual(['layer:denoise']);
    await idle(page);
    expect(model.tiles).toHaveLength(6);
    await expect(aiNoise(page)).toBeChecked();
    await expect(numberOf(page, 'AI noise reduction strength')).toBeVisible();
  });

  for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [390, 844],
  ]) {
    test(`asked for in the Add sheet, where it is got comes into view: ${width}×${height}`, async ({
      page,
    }) => {
      await noiseModel(page, { kept: false });
      const { asked, come } = await standInDownloads(page, ['denoise']);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await open(page, noisyPhoto(900, 600));
      const card = panelOf(page).locator('[data-models-card]');
      const get = card.getByRole('button', { name: 'Download' });
      const seen = async () => {
        await expect(get).toBeInViewport({ ratio: 1 });
        await expect(aiNoise(page)).toBeInViewport({ ratio: 1 });
        await expect(card).toBeInViewport({ ratio: 1 });
      };
      const addIt = async () => {
        const sheet = await openAdd(page);
        await sheet.getByRole('tab', { name: 'Adjustments' }).click();
        await sheet.getByRole('button', { name: 'AI noise reduction' }).click();
        await expect(sheet).toBeHidden();
      };
      await addIt();
      await seen();
      await expect(aiNoise(page)).toBeChecked();
      expect(await asked()).toBe(0);
      expect(await stepsOf(page)).toEqual([]);
      // Asked for again from there it is still wanted, and shown again.
      if (width < 640) {
        await page.getByRole('button', { name: 'Done', exact: true }).click();
      } else {
        await panelOf(page).evaluate((panel) =>
          panel.closest('[data-bar]')?.scrollTo({ top: 0 }),
        );
      }
      await expect(get).not.toBeInViewport();
      await addIt();
      await seen();
      await get.click();
      await come(0.4);
      await expect(card.getByRole('progressbar')).toBeInViewport({ ratio: 1 });
      await card.getByRole('button', { name: 'Stop' }).click();
      await expect(aiNoise(page)).not.toBeChecked();
      // By its switch at the very end of what shows, too.
      await aiNoise(page).evaluate((button) => {
        const values = button.closest('[data-bar]');
        const { bottom } = button.getBoundingClientRect();
        values?.scrollBy({
          top: bottom + 4 - values.getBoundingClientRect().bottom,
        });
      });
      await aiNoise(page).click();
      await expect(
        card.getByRole('button', { name: /Download|Try again/ }),
      ).toBeInViewport({ ratio: 1 });
    });
  }

  test('on a canvas with no photo it says why instead; the Add sheet puts it under everything', async ({
    page,
  }) => {
    await noiseModel(page);
    await page.goto('/');
    await open(page, noisyPhoto(900, 600));
    await add(page, 'layer:adjust', { exposure: 10 });
    await addByTyping(page, 'AI noise');
    await expect
      .poll(async () => (await stepsOf(page)).map(({ toolId }) => toolId))
      .toEqual(['layer:denoise', 'layer:adjust']);
    await idle(page);

    await call(page, 'new_canvas', {
      width: 600,
      height: 400,
      background: '#ffffff',
      name: 'paper',
    });
    await openGroup(page, 'Noise');
    await expect(aiNoise(page)).toBeDisabled();
    await expect(noise(page)).toContainText('no photo under the layers');
  });
});

test.describe('kept in a file', () => {
  // A private window has little room for files, and none is taken from it.
  test.use({ diskProfile: true });

  test('a project the person saves has what the model drew, with Recent off too', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const model = await noiseModel(page);
    await page.addInitScript(() =>
      localStorage.setItem('toollyst:works', 'off'),
    );
    await page.goto('/');
    await open(page, noisyPhoto(1500, 1000));
    await openGroup(page, 'Noise');
    await aiNoise(page).click();
    await idle(page);
    await expect.poll(() => model.tiles.length).toBeGreaterThan(4);
    const before = await colorsAt(page, PLACES);
    await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
    const panel = page.getByRole('dialog');
    await panel.getByRole('radio', { name: /^Project/ }).click();
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Save…' }).click(),
    ]);
    const chunks: Buffer[] = [];
    for await (const chunk of await saved.createReadStream()) {
      chunks.push(chunk as Buffer);
    }
    // The window begun again: nothing is remembered but the file.
    await page.goto('/');
    const all = model.tiles.length;
    await open(page, {
      name: 'mine.toollyst',
      mimeType: '',
      buffer: Buffer.concat(chunks),
    });
    await expect(ui(page).column).toBeVisible({ timeout: 20_000 });
    await idle(page);
    await openGroup(page, 'Noise');
    await expect(aiNoise(page)).toBeChecked();
    expect(await colorsAt(page, PLACES)).toEqual(before);
    expect(model.tiles).toHaveLength(all);
  });
});

test.describe('at work on 24 MP', () => {
  test.describe.configure({ timeout: 180_000 });

  test('at 100 % the tiles over what is seen come first, and those over what it is moved to next', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto());
    await add(page, 'layer:adjust', { exposure: 1 });
    await goTo100(page, 'Noise');
    await idle(page);
    const part = await shownPart(page);
    await keepStage(page, 'noisy');
    await aiNoise(page).click();
    await expect.poll(() => model.tiles.length).toBeGreaterThan(0);
    const under = 12;
    model.let(3);
    await expect.poll(() => model.tiles.length).toBeGreaterThan(3);
    expect(model.tiles.slice(0, 4).filter((each) => !over(part, each))).toEqual(
      [],
    );
    // Some of what is seen is clean already.
    await expect
      .poll(async () => {
        await keepStage(page, 'now');
        return (await offBy(page, 'noisy', 'now')).differ;
      })
      .toBeGreaterThan(0.1);

    // Moved to the photo's far corner: those there are next.
    for (let i = 0; i < 6; i++) await pan(page, -600, -350);
    const there = await shownPart(page);
    expect(there.right).toBeGreaterThan(part.right + 0.2);
    const sent = model.tiles.length;
    model.let(under);
    await expect.poll(() => model.tiles.length).toBeGreaterThan(sent + 5);
    // One was at the model's door already.
    const next = model.tiles.slice(sent + 1, sent + 5);
    expect(next.filter((each) => !over(there, each))).toEqual([]);
    model.let();
    await idle(page);
    expect(model.tiles).toHaveLength(COPY_TILES + FULL_TILES);
  });

  test('under a text, or shown whole, the smaller copy comes first; every order ends the same', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto());
    await add(page, 'layer:text', { text: 'Hi' });
    await goTo100(page, 'Noise');
    await idle(page);
    await aiNoise(page).click();
    model.let(4);
    await expect.poll(() => model.tiles.length).toBeGreaterThan(4);
    // The copy's tiles lie a quarter of the photo apart.
    expect(Math.abs(model.tiles[1].x - model.tiles[0].x)).toBeGreaterThan(0.15);
    model.let();
    await idle(page);
    expect(model.tiles).toHaveLength(COPY_TILES + FULL_TILES);
    const [one, two] = await colorsAt(page, [
      [(2700 + 0.5) / 6000, 0.7],
      [(2701 + 0.5) / 6000, 0.7],
    ]);
    // 70 % of 120 between neighbours is gone.
    expect(Math.abs(one[2] - two[2])).toBeLessThan(45);
  });

  test('nothing waits: what is over it follows a drag, a dropper picks, and all of it is said off the photo', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto());
    await add(page, 'layer:adjust', { exposure: 1 });
    await openGroup(page, 'Noise');
    await idle(page);
    const before = await ui(page).stage.boundingBox();
    await aiNoise(page).click();
    await expect(pill(page)).toBeVisible();
    await expect(pill(page)).toContainText(/\d+ of 132/);
    // Off the photo, which didn't move for it.
    const said = await pill(page).boundingBox();
    const photo = await ui(page).stage.boundingBox();
    expect(photo).toEqual(before);
    if (!said || !photo) throw new Error('not laid out');
    expect(said.y + said.height).toBeLessThanOrEqual(photo.y);
    // The same in its group, and folded away it goes on over the stage.
    await expect(noise(page).locator('[data-long-layer]')).toContainText('132');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    await openGroup(page, 'Light');

    // Before the copy's first tile is back, exposure follows the hand.
    await keepStage(page, 'dark');
    const started = Date.now();
    await dragSlider(page, 'Exposure', 0.8, { up: false });
    await expect
      .poll(
        async () => {
          await keepStage(page, 'light');
          return (await offBy(page, 'dark', 'light')).mean;
        },
        { intervals: [30] },
      )
      .toBeGreaterThan(8);
    expect(Date.now() - started).toBeLessThan(2500);
    await page.mouse.up();
    model.let(2);
    await expect
      .poll(async () => (await progressOf(page, await idOf(page)))?.done)
      .toBe(2);
    await expect(pill(page)).toContainText('2 of 132');

    // While a value is moved the model gets no tile, which would hold the
    // GPU for seconds: the one there comes back, the next goes after.
    await dragSlider(page, 'Exposure', 0.6, { up: false });
    const track = await sliderOf(page, 'Exposure').boundingBox();
    if (!track) throw new Error('not laid out');
    const there = model.tiles.length;
    model.let(3);
    // A hand still for a second has let go for now: a slow machine may keep
    // this one waiting that long, and a tile goes in each time.
    let still = 0;
    const began = Date.now();
    let last = began;
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(
        track.x + track.width * (i % 2 ? 0.6 : 0.7),
        track.y + 4,
      );
      await page.waitForTimeout(100);
      if (Date.now() - last > 900) still += 1;
      last = Date.now();
    }
    // One so slow that these moves take two seconds draws a picture in one:
    // what follows the hand is told of no sooner, and a tile may slip in
    // between two. All three that could come back would without the wait.
    const slow = last - began > 2000;
    expect(model.tiles.length - there).toBeLessThanOrEqual(
      slow ? Math.max(still, 2) : still,
    );
    await page.mouse.up();
    await expect.poll(() => model.tiles.length).toBeGreaterThan(there);

    // Tiles come and go off the window: nothing holds it up.
    await watchTasks(page);
    model.let(5);
    await expect
      .poll(async () => (await progressOf(page, await idOf(page)))?.done, {
        timeout: 30_000,
      })
      .toBe(10);
    expect(await longTasks(page)).toEqual([]);

    // The white balance dropper is answered now, not in minutes.
    await takeDropper(page);
    await pickAt(page, [0.5, 0.5]);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:adjust'))?.temperature)
      .not.toBeUndefined();

    // At any zoom, and with the group folded.
    await openGroup(page, 'Noise');
    await at100(page, 'Noise').click();
    await expect(pill(page)).toBeInViewport({ ratio: 1 });
    await noise(page).getByRole('heading').getByRole('button').click();
    await expect(pill(page)).toBeInViewport({ ratio: 1 });
    model.let();
    await idle(page);
    await expect(pill(page)).toHaveCount(0);
    expect(model.tiles).toHaveLength(COPY_TILES + FULL_TILES);
  });

  test('Stop is the switch: gone at once, no tile more, the strength kept; on again it goes on from there', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto());
    await add(page, 'layer:adjust', { exposure: 1 });
    await goTo100(page, 'Noise');
    await idle(page);
    const before = await colorsAt(page, [[0.3, 0.3]]);
    await keepStage(page, 'noisy');
    const changed = async () => {
      await keepStage(page, 'now');
      return (await offBy(page, 'noisy', 'now')).mean;
    };
    await aiNoise(page).click();
    await fill(page, 'AI noise reduction strength', 60);
    model.let(20);
    await expect
      .poll(async () => (await progressOf(page, await idOf(page)))?.done, {
        timeout: 60_000,
      })
      .toBe(20);
    // Clean where it is looked at.
    await expect.poll(changed).toBeGreaterThan(5);
    await pill(page).getByRole('button', { name: 'Stop' }).click();
    await expect(pill(page)).toHaveCount(0, { timeout: 300 });
    await expect(aiNoise(page)).not.toBeChecked();
    await expect.poll(changed, { timeout: 2000 }).toBeLessThan(0.5);
    // The one at the model goes through it, and no other.
    model.let();
    expect(await colorsAt(page, [[0.3, 0.3]])).toEqual(before);
    await page.waitForTimeout(500);
    expect(model.tiles.length).toBeLessThanOrEqual(20 + 1);
    expect((await valuesOf(page, 'layer:denoise'))?.strength).toBe(60);
    // One undo brings it back, where it was.
    await undoOnce(page);
    await expect(aiNoise(page)).toBeChecked();
    await idle(page);
    expect(model.tiles).toHaveLength(COPY_TILES + FULL_TILES);
  });

  test('another photo edited meanwhile, it ends by itself', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto(3000, 2000));
    await openGroup(page, 'Noise');
    await aiNoise(page).click();
    model.let(2);
    const first = await idOf(page);
    const other = (await call(page, 'new_canvas', {
      width: 400,
      height: 300,
      background: '#336699',
      name: 'other',
    })) as { photoId: string };
    await add(page, 'layer:adjust', { exposure: 30 });
    const [color] = await colorsAt(page, [[0.5, 0.5]], other.photoId);
    expect(color[2]).toBeGreaterThan(0x99);
    model.let();
    await expect
      .poll(async () => progressOf(page, first), { timeout: 60_000 })
      .toBeNull();
  });

  test('proposed by an agent: the copy first, the same progress, and nothing goes on once discarded', async ({
    page,
  }) => {
    const model = await noiseModel(page, { held: true });
    await page.goto('/');
    await open(page, noisyPhoto());
    await idle(page);
    const photoId = await idOf(page);
    await callTool(
      page,
      'add_layer',
      { photoId, toolId: 'layer:denoise', values: null, layerId: null },
      'propose',
    );
    await expect(pill(page)).toContainText('of 132');
    await expect(pill(page).getByRole('button')).toHaveCount(0);
    model.let(COPY_TILES);
    await expect
      .poll(() => model.tiles.length, { timeout: 60_000 })
      .toBeGreaterThan(COPY_TILES);
    expect(Math.abs(model.tiles[1].x - model.tiles[0].x)).toBeGreaterThan(0.15);
    const proposed = page.getByRole('region', { name: 'Proposed photo' });
    await expect(proposed.getByRole('img')).toBeVisible({ timeout: 10_000 });
    // A file of the photo as it is waits for none of it.
    const started = Date.now();
    await colorsAt(page, [[0.5, 0.5]], photoId);
    expect(Date.now() - started).toBeLessThan(15_000);
    // The person edits the photo themselves: what was proposed for it goes.
    await add(page, 'layer:adjust', { exposure: 5 });
    await expect(pill(page)).toHaveCount(0);
    // The one at the model goes through it, and no other.
    model.let();
    await page.waitForTimeout(1000);
    expect(model.tiles.length).toBeLessThanOrEqual(COPY_TILES + 1);
    // What was drawn for it is the photo's too, taken as it is or by hand.
    await openGroup(page, 'Noise');
    await aiNoise(page).click();
    await expect(aiNoise(page)).toBeChecked();
    await idle(page);
    expect(model.tiles).toHaveLength(COPY_TILES + FULL_TILES);
  });
});

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`getting its model and at work it fits every window, off the photo: ${language}, ${theme}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: theme });
      const model = await noiseModel(page, { held: true, kept: false });
      const { come } = await standInDownloads(page, ['denoise']);
      await page.goto(path);
      await open(page, noisyPhoto(1200, 800));
      const group = language === 'Korean' ? '노이즈' : 'Noise';
      const everywhere = async (check: () => Promise<void>) => {
        for (const [width, height] of [
          [1280, 800],
          [1024, 768],
          [820, 1180],
          [390, 844],
          [360, 560],
        ]) {
          await page.setViewportSize({ width, height });
          await openGroup(page, group);
          await settle(page);
          await check();
          const where = `${language}, ${theme}, ${width}×${height}`;
          expect(await wrappedLabels(page), where).toEqual([]);
          await expectNoCutText(page, where);
          await expectNoHorizontalOverflow(page);
        }
      };
      await openGroup(page, group);
      await aiNoise(page).click();
      const card = panelOf(page).locator('[data-models-card]');
      await everywhere(() => expect(card).toBeVisible());
      await card.getByRole('button').first().click();
      await come(0.3);
      await everywhere(() =>
        expect(card.getByRole('progressbar')).toBeVisible(),
      );
      await come(1);
      await expect(pill(page)).toBeVisible({ timeout: 20_000 });
      model.let(2);
      await expect(pill(page)).toContainText('2');
      await everywhere(async () => {
        await expect(
          panelOf(page).locator('[data-long-layer="group"]'),
        ).toBeVisible();
        // Beside a photo shown whole, however little room there is.
        await expect
          .poll(async () => {
            const said = await pill(page).boundingBox();
            const photo = await photoBox(page);
            return said ? said.y + said.height - photo.y : Number.NaN;
          })
          .toBeLessThanOrEqual(0);
        await expect(pill(page)).toBeInViewport({ ratio: 1 });
      });
      model.let();
    });
  }
}

test('the keyboard alone goes to 100 %, turns it on and stops it; a reader hears of it once, not at every tile', async ({
  page,
}) => {
  const model = await noiseModel(page, { held: true });
  await page.goto('/');
  await open(page, noisyPhoto(3000, 2000));
  await openGroup(page, 'Noise');
  await at100(page, 'Noise').focus();
  await page.keyboard.press('Space');
  await expect(at100(page, 'Noise')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(aiNoise(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(aiNoise(page)).toBeChecked();
  await expect(pill(page)).toBeVisible();
  // What is live says what goes on, not how far: that is a bar's value.
  const live = pill(page).getByRole('status');
  await expect(live).toHaveText('Reducing noise…');
  const bar = pill(page).getByRole('progressbar');
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  model.let(3);
  await expect(bar).toHaveAttribute('aria-valuenow', '3');
  await expect(bar).toHaveAttribute('aria-valuetext', /^3 of \d+/);
  await expect(live).toHaveText('Reducing noise…');
  await expect(pill(page).locator('[aria-live]')).toHaveCount(0);
  const stop = noise(page).getByRole('button', { name: 'Stop' });
  await stop.focus();
  await page.keyboard.press('Enter');
  await expect(pill(page)).toHaveCount(0);
  await expect(aiNoise(page)).not.toBeChecked();
  model.let();
});
