import type { Page } from '@playwright/test';

import {
  addLayer,
  call,
  launchFile,
  standInLaunchQueue,
  start,
  unzip,
} from '../engine/agent';
import { keptOf } from '../engine/files/on-disk';
import { startWithEveryModel } from '../engine/models/every-model';
import {
  drawn,
  failing,
  idle,
  reopened,
  savedProject,
} from '../engine/models/kept';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';

/*
 * What the models made for a photo, where the disk has little room (S-36):
 * the settings and the small answers are kept whatever the room, a large
 * one is left out and the layer that will run again is said, once, in the
 * page's language; Settings says how much is kept.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 60_000 });

const GIB = 1024 ** 3;

/** The device says it has `free` bytes of disk left, from the next page on. */
const withFree = (page: Page, free: number) =>
  page.addInitScript((free) => {
    navigator.storage.estimate = async () => ({ quota: free, usage: 0 });
  }, free);

/** A sky's mask, and twice the pixels: 8.6 MP of them, by far more than a small answer. */
async function maskedAndLarger(page: Page) {
  await addLayer(page, 'layer:adjust', {
    exposure: -10,
    mask: 'area',
    maskSelection: {
      parts: [{ op: 'add', shape: { kind: 'sky' } }],
      feather: 0,
      invert: false,
    },
  });
  await addLayer(page, 'layer:upscale', { factor: '2' });
}

const kindsKept = async (page: Page, photoId: string) =>
  Object.entries(await keptOf(page, photoId).catch(() => ({})))
    .filter(([path, size]) => path.startsWith('answers/') && size > 0)
    .map(([path]) => path.slice(8).split('-')[0])
    .sort();

for (const { path, title, layer, settings, row, unit } of [
  {
    path: '/',
    title: 'No room to keep part of your work',
    layer: 'when you open this photo: Upscale.',
    settings: 'Settings',
    row: 'Results of the models',
    unit: /[\d.]+ (KB|MB)$/,
  },
  {
    path: '/ko',
    title: '작업의 일부를 저장할 공간이 없습니다',
    layer: '다음 레이어를 다시 계산합니다: 업스케일.',
    settings: '설정',
    row: '모델의 결과',
    unit: /[\d.]+ (KB|MB)$/,
  },
]) {
  test(`with less free than the system keeps, a large answer alone is left out, and said once (${path})`, async ({
    page,
  }) => {
    const model = await startWithEveryModel(page);
    await withFree(page, 3 * GIB);
    await start(page, path);
    const { photoId } = await drawn(page, model, [1800, 1200], maskedAndLarger);
    const said = page.getByText(title);
    await expect(said).toBeVisible();
    await expect(page.getByText(layer)).toBeVisible();
    await expect.poll(() => kindsKept(page, photoId)).toEqual(['sky']);
    // Said once, however often it is saved.
    await call(page, 'rename_photo', { photoId, name: 'again.png' });
    await expect
      .poll(async () => JSON.stringify(await keptOf(page, photoId)))
      .toContain('work.json');
    await expect(said).toHaveCount(1);
    await page.screenshot({
      path: test.info().outputPath('no-room.png'),
    });

    // Opened again: the sky from its file, the pixels by the model.
    const { runs } = model;
    const before = { ...runs };
    await reopened(page);
    expect(await failing(page, photoId)).toEqual([]);
    expect(runs.sky).toBe(before.sky);
    expect(runs.upscale).toBeGreaterThan(before.upscale);

    // Settings says what is kept.
    await ui(page).homeButton.click();
    await ui(page).home.getByRole('button', { name: settings }).click();
    const dialog = page.getByRole('dialog', { name: settings });
    await dialog.getByRole('tab').nth(2).click();
    const kept = dialog.getByText(row, { exact: true });
    await expect(kept).toBeVisible();
    // And how much what was done takes, beside it.
    await expect(dialog.getByText(unit)).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'your work');
    await page.screenshot({
      path: test.info().outputPath('your-work.png'),
    });
  });
}

test('a project whose large answer has no room opens without that one alone', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  const model = await startWithEveryModel(page);
  await drawn(page, model, [1800, 1200], maskedAndLarger);
  const project = await savedProject(page);
  const size = (kind: string) =>
    unzip(project.buffer).find(({ name }) => name.startsWith(`answers/${kind}`))
      ?.bytes.length ?? 0;
  const others = project.buffer.length - size('upscale');
  expect(size('sky')).toBeGreaterThan(0);
  expect(size('upscale')).toBeGreaterThan(others / 4);

  // Room for all but the large one, past what the system keeps.
  await withFree(page, 4 * GIB + others + size('upscale') / 2);
  await start(page);
  const before = { ...model.runs };
  await launchFile(page, project);
  await idle(page);
  expect(await failing(page, null)).toEqual([]);
  expect(model.runs.sky).toBe(before.sky);
  expect(model.runs.upscale).toBeGreaterThan(before.upscale);
});
