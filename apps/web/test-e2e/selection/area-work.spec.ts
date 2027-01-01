import type { Page } from '@playwright/test';
import { addLayer, call, setValues } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  test,
  ui,
} from '../fixtures';
import { setEdge } from '../masks/refined';
import { nameLong } from '../screens/layout-shift';
import { THINGS } from '../things';
import { areaStage, take, title, undoOn, type XY } from './area-draw';
import {
  aimLine,
  apart,
  apartBy,
  type Box,
  coveredBox,
  doWork,
  idle,
  keepPicture,
  lassoRound,
  pixelsOf,
  selectionAgain,
  stepsNow,
  toolsNow,
  type WorkId,
  work,
  workButton,
} from './area-work';
import { areaTool, finder, openThings, THINGS_SIZE } from './find';
import { edgeThere, maskOf, selectArea } from './selection';

/*
 * What is done with a selection, by a hand (docs/build/items/S-23.md):
 * where the nine stand, that each is one undo and changes only what is
 * selected, and that the selection stays what it was.
 */

const EACH: readonly WorkId[] = [
  'fill',
  'erase',
  'adjust',
  'mask',
  'layer',
  'move',
  'background',
  'crop',
  'stroke',
  'path',
];
const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const [W, H] = THINGS_SIZE;

/** A rectangle of the photo's pixels, as an agent selects it. */
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});

/** The ball, and well round it. */
const BALL: Box = [370, 210, 510, 350];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`where they stand, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test('all ten by name over refining; with each tool that selects, four and the rest behind More, always in view', async ({
      page,
    }) => {
      await openThings(page, { items: ALL });
      await selectArea(page, rectOf(BALL));
      await edgeThere(page);
      await expect(work(page)).toHaveAttribute('data-area-work', 'all');
      const refine = ui(page).column.getByRole('heading', {
        name: 'Refine selection',
      });
      for (const id of EACH) {
        await expect(workButton(page, id)).toBeInViewport({ ratio: 1 });
        await expect(workButton(page, id)).not.toHaveText('');
      }
      const [group, under] = [
        await work(page).boundingBox(),
        await refine.boundingBox(),
      ];
      expect((group?.y ?? 0) + (group?.height ?? 0)).toBeLessThanOrEqual(
        under?.y ?? 0,
      );
      await expectNoCutText(page);
      // Nowhere else too: those with buttons are in no list.
      await expect(
        page.locator(
          '[data-feature="fill-area"], [data-feature="stroke-area"], [data-feature="retouch-area"], [data-feature="delete-area"], [data-feature="mask-from-area"], [data-feature="copy-area"], [data-feature="crop-to-selection"]',
        ),
      ).toHaveCount(0);

      await take(page, 'm');
      const tools = await ui(page)
        .column.locator('[data-area-tool]')
        .evaluateAll((all) =>
          all.map((each) => each.getAttribute('data-area-tool') as string),
        );
      expect(tools).toHaveLength(10);
      const photo = await ui(page).stage.boundingBox();
      for (const tool of tools) {
        await areaTool(page, tool).click();
        await expect(work(page)).toHaveAttribute('data-area-work', 'row');
        for (const id of [...EACH.slice(0, 4), 'more']) {
          await expect(
            work(page).locator(`[data-work="${id}"]`),
            `${tool}: ${id}`,
          ).toBeInViewport({ ratio: 1 });
        }
        for (const value of ['Soften edge', 'Move edge']) {
          await expect(
            ui(page).column.getByRole('spinbutton', { name: value }),
          ).toBeInViewport({ ratio: 1 });
        }
        await expect(aimLine(page)).toBeInViewport({ ratio: 1 });
        // Nothing of it is over the photo.
        expect(await ui(page).stage.boundingBox()).toEqual(photo);
      }
      await expectNoCutText(page);
    });
  });
}

test('selecting, letting go and a layer of any name move nothing', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await take(page, 'l');
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  const selected = await measureLayout(page, ':is([data-area-work] *)');
  await page.keyboard.press('ControlOrMeta+d');
  await expect(aimLine(page)).toHaveText('Nothing is selected');
  await expect(workButton(page, 'erase')).toBeDisabled();
  const changes = layoutChanges(
    selected,
    await measureLayout(page, ':is([data-area-work] *)'),
  );
  expect(changes).toEqual([]);

  // A layer it is on, of a name as long as a person likes: still one line.
  const { layerId } = (await addLayer(page, 'layer:text', {
    text: 'Title',
    position: 'free',
    placement: { x: 0.6, y: 0.5, width: 0.3, height: 0.3, rotation: 0 },
  })) as { layerId: string };
  await idle(page);
  await nameLong(page, layerId);
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await expect(aimLine(page)).toContainText('…');
  await expect(aimLine(page)).toContainText('Erasing');
  const long = await measureLayout(page, ':is([data-area-work] *)');
  expect(layoutChanges(selected, long, true)).toEqual([]);
  await expectNoCutText(page);
  expect(LONG_NAME.length).toBeGreaterThan(60);
});

/** What is selected for each that changes it at once: drawn and soft, or found and refined. */
const SELECTED: Record<string, (page: Page) => Promise<unknown>> = {
  'a soft lasso': async (page) => {
    await take(page, 'l');
    await lassoRound(page, BALL);
    await page.keyboard.press('Escape');
    await expect(areaStage(page)).toHaveCount(0);
    await setEdge(page, 'Soften edge', 4);
  },
  'a subject refined': async (page) => {
    await take(page, 'm');
    await finder(page, 'subject').click();
    await expect(title(page)).toContainText('Subject');
    await edgeThere(page);
    await page.keyboard.press('Escape');
    await call(page, 'selection', {
      photoId: null,
      action: 'refine',
      amount: 0.5,
    });
    await setEdge(page, 'Soften edge', 2);
  },
};

for (const [name, select] of Object.entries(SELECTED)) {
  test(`${name}: each that changes it at once is one undo, and past it nothing changes`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openThings(page, { items: ALL });
    await select(page);
    await edgeThere(page);
    await keepPicture(page, 'before');
    const before = await maskOf(page);
    expect(before?.all).toBeGreaterThan(5000);
    expect(before?.between).toBeGreaterThan(200);

    /** One undo, and all is as it was in `from`. */
    const undone = async (id: WorkId, from: string, tools: string[]) => {
      await undo(page);
      await idle(page);
      expect(await toolsNow(page), id).toEqual(tools);
      await keepPicture(page, 'undone');
      expect((await apart(page, from, 'undone')).count, id).toBe(0);
      await expect(undoOn(page)).toHaveAccessibleName(/^Undo/);
      // The selection's own list is turned back to.
      if (!(await work(page).count())) await selectionAgain(page);
    };
    /** Nothing changed more than `by` px past what is selected, which is as it was. */
    const done = async (id: WorkId, by = 0) => {
      await idle(page);
      await keepPicture(page, id);
      const difference = await apartBy(page, 'before', id, by);
      expect(difference.outside, `${id}: ${JSON.stringify(difference)}`).toBe(
        0,
      );
      expect((await maskOf(page))?.digest, id).toBe(before?.digest);
      await undone(id, 'before', []);
      return difference;
    };

    await doWork(page, 'fill');
    await page.locator('[data-fill-way="color"]').click();
    await ui(page)
      .column.getByRole('textbox', { name: 'Color hex' })
      .fill('#00ff00');
    await page.getByRole('button', { name: 'Apply' }).click();
    expect((await done('fill')).count).toBeGreaterThan(5000);

    await doWork(page, 'erase');
    await expect.poll(() => toolsNow(page)).toEqual(['layer:inpaint']);
    // The margin past it: 1.2 % of 400 px.
    expect((await done('erase', 5)).count).toBeGreaterThan(5000);

    await doWork(page, 'adjust');
    await expect.poll(() => toolsNow(page)).toEqual(['layer:adjust']);
    const adjusted = (await stepsNow(page))[0].stepId as string;
    await setValues(page, adjusted, { exposure: -1 });
    await idle(page);
    await keepPicture(page, 'adjust');
    const darker = await apartBy(page, 'before', 'adjust');
    expect(darker.count).toBeGreaterThan(5000);
    expect(darker.outside).toBe(0);
    await undo(page);
    await done('adjust');

    await doWork(page, 'layer');
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await done('layer');

    await doWork(page, 'stroke');
    await ui(page).column.getByRole('spinbutton', { name: 'Width' }).fill('6');
    await page.locator('[data-stroke="outside"]').click();
    await ui(page)
      .column.getByRole('textbox', { name: 'Color hex' })
      .fill('#7030a0');
    await page.getByRole('button', { name: 'Apply' }).click();
    expect((await done('stroke', 7)).count).toBeGreaterThan(500);

    await doWork(page, 'background');
    await expect.poll(() => toolsNow(page)).toEqual(['layer:cutout']);
    await idle(page);
    await keepPicture(page, 'background');
    // All that is selected is as it was; far from it there is nothing.
    const alone = await apartBy(page, 'before', 'background');
    expect(alone.inside).toBe(0);
    expect(alone.outside).toBeGreaterThan(50_000);
    expect((await pixelsOf(page, 'background', [[300, 40]]))[0][3]).toBe(0);
    await undone('background', 'before', []);

    const box = await coveredBox(page);
    await doWork(page, 'crop');
    await expect.poll(() => toolsNow(page)).toEqual(['layer:crop']);
    await idle(page);
    await keepPicture(page, 'crop');
    const cut = (await apart(page, 'before', 'crop')).sizes ?? [];
    expect(Math.abs(cut[2] - (box[2] - box[0]))).toBeLessThanOrEqual(1);
    expect(Math.abs(cut[3] - (box[3] - box[1]))).toBeLessThanOrEqual(1);
    await undone('crop', 'before', []);
    expect((await maskOf(page))?.digest).toBe(before?.digest);

    // A layer that darkens all of it, and only there with the mask.
    const { stepId } = await addLayer(page, 'layer:adjust', { exposure: -1 });
    await call(page, 'select', { photoId: null, id: stepId, same: null });
    await selectionAgain(page);
    await idle(page);
    await keepPicture(page, 'dark');
    await doWork(page, 'mask');
    await expect
      .poll(async () => (await stepsNow(page))[0].values?.mask ?? 'none')
      .not.toBe('none');
    await idle(page);
    await keepPicture(page, 'mask');
    const masked = await apartBy(page, 'before', 'mask');
    expect(masked.count).toBeGreaterThan(5000);
    expect(masked.outside).toBe(0);
    await undone('mask', 'dark', ['layer:adjust']);
  });
}

test('a subject refined: as a mask, erased, its background removed, and the same subject still, its model run once', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const models = await openThings(page, { items: ALL });
  await addLayer(page, 'layer:adjust', { exposure: 0.3 });
  const text = (await addLayer(page, 'layer:text', {
    text: 'Title',
    position: 'free',
    placement: { x: 0.02, y: 0.02, width: 0.2, height: 0.1, rotation: 0 },
  })) as { stepId: string };
  await idle(page);
  await take(page, 'm');
  await finder(page, 'subject').click();
  await expect(title(page)).toContainText('Subject');
  await edgeThere(page);
  const soft = ui(page).column.getByRole('spinbutton', {
    name: 'Soften edge',
  });
  await soft.fill('2');
  await soft.press('Enter');
  await soft.blur();
  await edgeThere(page);
  const subject = await maskOf(page);
  const ran = models.runs.subject;
  expect(ran).toBeGreaterThan(0);

  await doWork(page, 'erase');
  await expect.poll(() => toolsNow(page)).toContain('layer:inpaint');
  await idle(page);
  await edgeThere(page);
  expect((await maskOf(page))?.digest).toBe(subject?.digest);
  await doWork(page, 'background');
  await expect.poll(() => toolsNow(page)).toContain('layer:cutout');
  await idle(page);
  await edgeThere(page);
  expect((await maskOf(page))?.digest).toBe(subject?.digest);
  await doWork(page, 'adjust');
  await expect
    .poll(async () =>
      (await toolsNow(page)).filter((tool) => tool === 'layer:adjust'),
    )
    .toHaveLength(2);
  await idle(page);
  expect((await maskOf(page))?.digest).toBe(subject?.digest);
  expect(models.runs.subject).toBe(ran);
  // The text laid over it all is where it was, and as it was.
  expect(
    (await stepsNow(page)).some(({ stepId }) => stepId === text.stepId),
  ).toBe(true);
});

test('a color selected over an exposure stays the same as things are erased under it', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  await idle(page);
  await selectArea(page, {
    kind: 'color',
    xy: [THINGS.ball.at[0] / W, THINGS.ball.at[1] / H],
    tolerance: 12,
  });
  await edgeThere(page);
  const ball = await maskOf(page);
  expect(ball?.all).toBeGreaterThan(10_000);
  await doWork(page, 'erase');
  await expect.poll(() => toolsNow(page)).toContain('layer:inpaint');
  await idle(page);
  await edgeThere(page);
  expect((await maskOf(page))?.digest).toBe(ball?.digest);
  await keepPicture(page, 'erased');
  const [middle] = await pixelsOf(page, 'erased', [THINGS.ball.at as XY]);
  // White is all that is round it.
  expect(Math.min(...middle.slice(0, 3))).toBeGreaterThan(200);
});
