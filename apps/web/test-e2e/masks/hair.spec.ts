import { addLayer, call, colorsAt } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { idle, isSaved } from '../engine/models/kept';
import { expect, settle, test, ui } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { finding, modelsCard } from '../selection/find';
import {
  useSelection as changeSelection,
  edgeThere,
  maskOf,
  selectArea,
} from '../selection/selection';
import {
  expectHair,
  hairButton,
  hairNow,
  openHairy,
  STRANDS,
  strandAt,
} from './hair';
import { maskInHand, partNames } from './mask';
import {
  DISC,
  HAIR,
  hairyPhoto,
  lookAs,
  paint,
  refineIt,
  selectDisc,
  setEdge,
} from './refined';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

test('the hair along the edge is found strand by strand, one undo; a value after it asks the model nothing', async ({
  page,
}) => {
  const { runs } = await openHairy(page);
  const before = await hairNow(page);
  expect(before.on).toBe(0);
  await refineIt(page);
  await hairButton(page).click();
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expectHair(page);
  await edgeThere(page);
  const found = await hairNow(page);
  const asked = runs.hair;
  // The whole small, then the squares along the edge.
  expect(asked).toBeGreaterThan(1);

  await setEdge(page, 'Move edge', 4);
  await expect
    .poll(async () => (await hairNow(page)).beside)
    .toBeGreaterThan(120);
  await setEdge(page, 'Move edge', 0);
  await expect
    .poll(async () => (await hairNow(page)).digest)
    .toBe(found.digest);
  expect(runs.hair).toBe(asked);

  // Pressed again it is let go of; Undo brings it back, and another takes back the finding.
  await hairButton(page).click();
  await expect
    .poll(async () => (await hairNow(page)).digest)
    .toBe(before.digest);
  await page.keyboard.press(`${MOD}+z`);
  await expect
    .poll(async () => (await hairNow(page)).digest)
    .toBe(found.digest);
  expect(runs.hair).toBe(asked);
});

test('by the keyboard alone, and one undo takes the finding back', async ({
  page,
}) => {
  await openHairy(page);
  const before = await hairNow(page);
  await refineIt(page);
  // On from Auto, over what helps with the brushes.
  await ui(page).column.getByRole('button', { name: 'Auto' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(hairButton(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expectHair(page);
  await page.keyboard.press(`${MOD}+z`);
  await expect
    .poll(async () => (await hairNow(page)).digest)
    .toBe(before.digest);
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('a brush has the model look farther, and puts back what was there before the hair', async ({
  page,
}) => {
  await openHairy(page);
  await refineIt(page);
  await hairButton(page).click();
  await expectHair(page);
  await edgeThere(page);
  // Past the band, 38 pixels from the edge: the end of one of the longest strands.
  const far = [strandAt(32, 274)];
  expect((await hairNow(page, far)).on).toBe(0);
  const { column } = ui(page);
  await column.locator('[data-brush="find"]').click();
  await column.getByRole('spinbutton', { name: 'Brush size' }).fill('60');
  await page.keyboard.press('Enter');
  const [x, y] = far[0].on;
  await paint(page, HAIR, [
    [x, y - 40],
    [x + 4, y + 40],
  ]);
  await expectHair(page, far);

  await column.locator('[data-brush="back"]').click();
  const { on } = strandAt(6, DISC.body + 25);
  await paint(page, HAIR, [on, [on[0] + 2, on[1] + 2]]);
  await expect.poll(async () => (await maskOf(page, [on]))?.values[0]).toBe(0);
  // What the model found elsewhere stays.
  await expectHair(page, far);
});

test('without its model it says how large it is; Escape leaves all as it was', async ({
  page,
}) => {
  await openHairy(page, { here: false });
  const before = (await maskOf(page))?.digest;
  await refineIt(page);
  await hairButton(page).click();
  await expect(modelsCard(page)).toContainText('hair');
  await expect(modelsCard(page)).toContainText('MB');
  await page.keyboard.press('Escape');
  await expect(modelsCard(page)).toHaveCount(0);
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'false');
  expect((await maskOf(page))?.digest).toBe(before);
});

test('stopped while it looks, nothing changes, and what was left to look at is not looked at', async ({
  page,
}) => {
  const { runs, ended } = await openHairy(page, { hold: { hair: 700 } });
  const before = (await maskOf(page))?.digest;
  await refineIt(page);
  await hairButton(page).click();
  await expect(finding(page)).toContainText('Finding the hair');
  await expect(finding(page)).toContainText('%', { timeout: 10_000 });
  await finding(page).getByRole('button', { name: 'Stop' }).click();
  await expect(finding(page)).toHaveCount(0);
  await expect.poll(() => runs.hair - ended.hair).toBe(0);
  const looked = runs.hair;
  await page.waitForTimeout(1500);
  expect(runs.hair).toBeLessThanOrEqual(looked + 1);
  expect((await maskOf(page))?.digest).toBe(before);
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('everything selected has no edge to look along: it says so', async ({
  page,
}) => {
  const { runs } = await openHairy(page);
  await selectArea(page, { kind: 'all' });
  await refineIt(page);
  await hairButton(page).click();
  await expect(
    page.getByText('There is no edge to find hair along'),
  ).toBeVisible();
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'false');
  expect(runs.hair).toBe(0);
});

test('an agent has it found too, and what it is of the edge is told', async ({
  page,
}) => {
  await openHairy(page);
  const before = await hairNow(page);
  await changeSelection(page, { action: 'refine', refine: { hair: true } });
  await expectHair(page);
  await changeSelection(page, { action: 'refine', refine: { hair: false } });
  await expect
    .poll(async () => (await hairNow(page)).digest)
    .toBe(before.digest);
});

test('a crop takes it along, and the model is not asked again', async ({
  page,
}) => {
  const { runs } = await openHairy(page);
  await refineIt(page);
  await hairButton(page).click();
  await expectHair(page);
  await edgeThere(page);
  const asked = runs.hair;
  await addLayer(page, 'layer:crop', {
    area: { x: 0.1, y: 0, width: 0.9, height: 1 },
  });
  const by = ([x, y]: XY): XY => [x - HAIR[0] * 0.1, y];
  await expectHair(
    page,
    STRANDS.map(({ on, beside }) => ({ on: by(on), beside: by(beside) })),
  );
  expect(runs.hair).toBe(asked);
});

test('looked back at while held, the edge is as it was before the hair', async ({
  page,
}) => {
  await openHairy(page);
  await refineIt(page);
  // How much of the ring the hair is in is white, by the mask as it shows.
  const { x, y, width, height } = (await ui(page).stage.boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  const ring = async () => {
    const png = await page.screenshot({ clip: { x, y, width, height } });
    return page.evaluate(
      async ({ data, disc, size }) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${data}`)).blob(),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        let sum = 0;
        for (let k = 0; k < 720; k++) {
          const a = (k * Math.PI) / 360;
          const at = [
            (disc.x + 245 * Math.cos(a)) / size[0],
            (disc.y + 245 * Math.sin(a)) / size[1],
          ];
          sum += context.getImageData(
            Math.floor(at[0] * bitmap.width),
            Math.floor(at[1] * bitmap.height),
            1,
            1,
          ).data[0];
        }
        return sum / 720;
      },
      { data: png.toString('base64'), disc: DISC, size: HAIR },
    );
  };
  await lookAs(page, 'mask');
  const before = await ring();
  expect(before).toBeLessThan(5);
  await hairButton(page).click();
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(ring).toBeGreaterThan(40);
  await page.keyboard.down('Shift');
  await page.keyboard.down('F');
  await expect.poll(ring).toBeLessThan(5);
  await page.keyboard.up('F');
  await page.keyboard.up('Shift');
  await expect.poll(ring).toBeGreaterThan(40);
});

test('the edge of a layer’s mask has its hair found the same way', async ({
  page,
}) => {
  await openHairy(page);
  const { stepId } = await addLayer(page, 'layer:adjust', { exposure: -60 });
  await changeSelection(page, { action: 'mask', ids: [stepId] });
  await changeSelection(page, { action: 'deselect' });
  await settle(page);
  const { on, beside } = STRANDS[1];
  const colors = () =>
    colorsAt(
      page,
      [on, beside].map(([x, y]): XY => [x / HAIR[0], y / HAIR[1]]),
    );
  const [strand, ground] = await colors();
  await call(page, 'select', { photoId: null, id: stepId });
  await page.keyboard.press('q');
  await maskInHand(page).locator('[data-mask-refine]').click();
  await hairButton(page).click();
  await expect(hairButton(page)).toHaveAttribute('aria-pressed', 'true');
  // The strand is darker now, the ground beside it as it was.
  await expect
    .poll(async () => {
      const [now, by] = await colors();
      const off = (a: number[], b: number[]) =>
        Math.max(...a.map((value, i) => Math.abs(value - b[i])));
      return off(now, strand) > 15 && off(by, ground) < 12;
    })
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect
    .poll(() => partNames(page))
    .toEqual([expect.any(String), 'Refined edge']);
});

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('opened again it is all there, and the model is not asked', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { runs } = await openHairy(page);
    const file = await hairyPhoto(page);
    await call(page, 'close_photo', { photoId: null });
    await openFromDisk(page, { ...file, name: 'from-disk.png' });
    await settle(page);
    await selectDisc(page);
    await edgeThere(page);
    await refineIt(page);
    await hairButton(page).click();
    await expectHair(page);
    const found = await hairNow(page);
    const asked = runs.hair;
    await expect.poll(() => isSaved(page), { timeout: 20_000 }).toBe(true);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    await edgeThere(page);
    expect((await hairNow(page)).digest).toBe(found.digest);
    expect(runs.hair).toBe(asked);
  });
});
