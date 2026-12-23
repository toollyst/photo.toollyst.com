import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { _electron as electron, type Page } from '@playwright/test';

import { SOFTWARE_ARG } from '../electron/gpu-choice';
import {
  expect,
  layerRows,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * A machine with no GPU the engine can use runs the same engine on
 * WebGPU's software adapter (SwiftShader), slower, and is told so once;
 * it is never refused (the user, 2026-10-25; RT-169). The app starts
 * with Chromium's blocklist in force; the window asks for an adapter
 * first thing, and with none the app starts again once onto SwiftShader
 * (`electron/gpu.ts`), asking the editor first as quitting does, the
 * files it was asked to open passed on. Here the relaunch is written to
 * a log instead (`PHOTO_DESKTOP_RELAUNCH_LOG`), and the test launches
 * what it says. Which launches start where, and what is remembered, is
 * the Vitest of `gpu-choice.ts`.
 */

type Gpu = {
  requestAdapter(options: object): Promise<{
    info: { isFallbackAdapter?: boolean };
  } | null>;
};

/** What the window's WebGPU gives: the GPU's adapter, and the software one. */
const adapters = (page: Page) =>
  page.evaluate(async () => {
    const { gpu } = navigator as unknown as { gpu?: Gpu };
    const gpuAdapter = await gpu?.requestAdapter({
      powerPreference: 'high-performance',
    });
    const fallback = await gpu?.requestAdapter({ forceFallbackAdapter: true });
    return {
      gpu: gpuAdapter ? !gpuAdapter.info.isFallbackAdapter : null,
      fallback: fallback ? Boolean(fallback.info.isFallbackAdapter) : null,
    };
  });

/** The relaunches the app wrote to `log`, each its arguments. */
const relaunches = (log: string): string[][] =>
  existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string[])
    : [];

const BLUE: [number, number, number] = [40, 60, 200];

// Each launch here has its own switches: not the software GPU the rest of
// the suite may be run on (playwright.config.ts).
test.beforeAll(() => {
  delete process.env.PHOTO_DESKTOP_SOFTWARE_GPU;
});

test('on the app’s own switches the blocklist holds: the GPU answers, no software adapter, no relaunch', async ({
  launch,
  dataFolder,
}) => {
  const log = join(tempFolder('photo-relaunch-'), 'relaunch.log');
  const { page } = await launch({
    env: { PHOTO_DESKTOP_RELAUNCH_LOG: log },
  });
  expect(await adapters(page)).toEqual({ gpu: true, fallback: null });
  await openPhotos(page, [solidPhoto('calm.png', 64, 64, BLUE)]);
  expect(relaunches(log)).toEqual([]);
  expect(
    JSON.parse(readFileSync(join(dataFolder, 'gpu.json'), 'utf8')),
  ).toEqual({});
});

test('a machine whose GPU gives no adapter starts again once onto SwiftShader, its file passed on, told once', async ({
  launch,
  dataFolder,
  mcpPort,
}) => {
  const folder = tempFolder('photo-relaunch-');
  const log = join(folder, 'relaunch.log');
  const photo = join(folder, 'first.png');
  writeFileSync(photo, solidPhoto('first.png', 320, 200, [200, 40, 40]).buffer);
  const env = {
    PHOTO_DESKTOP_NO_GPU: '1',
    PHOTO_DESKTOP_RELAUNCH_LOG: log,
  };
  // The first launch: its window finds no adapter, and the app goes.
  const first = await electron.launch({
    args: ['.', photo],
    cwd: join(__dirname, '..'),
    timeout: 30_000,
    env: {
      ...process.env,
      PHOTO_DESKTOP_USER_DATA: dataFolder,
      PHOTO_DESKTOP_MCP_PORT: String(mcpPort),
      PHOTO_DESKTOP_NO_UPDATES: '1',
      PHOTO_DESKTOP_HIDDEN: process.env.PHOTO_DESKTOP_HIDDEN ?? '1',
      ...env,
    },
  });
  const gone = new Promise((resolve) => first.process().once('exit', resolve));
  await gone;
  await quit(first);
  const [args, ...more] = relaunches(log);
  expect(more).toEqual([]);
  expect(args).toContain(SOFTWARE_ARG);
  expect(args).toContain(photo);
  expect(
    JSON.parse(readFileSync(join(dataFolder, 'gpu.json'), 'utf8')),
  ).toMatchObject({ misses: 1, launches: 0 });

  // The relaunch: SwiftShader, the photo it was asked to open, said once.
  const { page } = await launch({ files: [photo, SOFTWARE_ARG], env });
  expect(await adapters(page)).toEqual({ gpu: false, fallback: true });
  await expect(photoName(page)).toHaveText('first.png');
  const stage = page.getByRole('region', { name: 'Photo' });
  await expect(stage).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('img', { name: 'first.png' })).toBeVisible();
  await expect(page.getByText('has no GPU the editor can use')).toHaveCount(1);
  // Never a second relaunch.
  expect(relaunches(log)).toHaveLength(1);
});

test('starting again with an edited photo open keeps it in Recent', async ({
  launch,
}) => {
  const log = join(tempFolder('photo-relaunch-'), 'relaunch.log');
  const first = await launch({
    env: { PHOTO_DESKTOP_GPU_HOLD: '1', PHOTO_DESKTOP_RELAUNCH_LOG: log },
  });
  await openPhotos(first.page, [solidPhoto('calm.png', 64, 64, BLUE)]);
  await first.page.keyboard.press('t');
  await expect(layerRows(first.page)).toHaveCount(2);
  // At once: the edit still waits to be written when the answer comes.
  await Promise.all([
    first.page.waitForEvent('close'),
    first.app.evaluate(() =>
      (globalThis as { photoGpuAnswer?: () => void }).photoGpuAnswer?.(),
    ),
  ]);
  await quit(first.app);
  expect(relaunches(log)).toHaveLength(1);

  const { page } = await launch();
  await page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: /calm\.png/ })
    .first()
    .click();
  await expect(photoName(page)).toHaveText('calm.png');
  await expect(layerRows(page)).toHaveCount(2);
});

test('with Recent off it asks before starting again, and Stay keeps the photo without a relaunch', async ({
  launch,
}) => {
  const log = join(tempFolder('photo-relaunch-'), 'relaunch.log');
  const { app, page } = await launch({
    env: { PHOTO_DESKTOP_GPU_HOLD: '1', PHOTO_DESKTOP_RELAUNCH_LOG: log },
  });
  await page.evaluate(() => localStorage.setItem('toollyst:works', 'off'));
  await page.reload();
  await openPhotos(page, [solidPhoto('calm.png', 64, 64, BLUE)]);
  await page.keyboard.press('t');
  await expect(layerRows(page)).toHaveCount(2);
  await app.evaluate(() =>
    (globalThis as { photoGpuAnswer?: () => void }).photoGpuAnswer?.(),
  );
  const ask = page.getByRole('alertdialog', { name: 'Recent is off' });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('has no GPU the editor can use');
  await expect(
    ask.getByRole('button', { name: 'Restart anyway' }),
  ).toBeVisible();
  await ask.getByRole('button', { name: 'Stay' }).click();
  await expect(ask).toBeHidden();
  await expect(layerRows(page)).toHaveCount(2);
  expect(relaunches(log)).toEqual([]);
});

test('on SwiftShader from the start the photos are drawn, told once', async ({
  launch,
}) => {
  const { page } = await launch({ env: { PHOTO_DESKTOP_SOFTWARE_GPU: '1' } });
  const told = page.getByText('has no GPU the editor can use');
  await openPhotos(page, [solidPhoto('first.png', 320, 200, [200, 40, 40])]);
  await expect(told).toHaveCount(1);
  // Drawn: the stage has its picture and is not waiting on the engine.
  const stage = page.getByRole('region', { name: 'Photo' });
  await expect(stage).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('img', { name: 'first.png' })).toBeVisible();
  // Another photo, while the first word still shows: not said again.
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  await openPhotos(page, [solidPhoto('second.png', 200, 320, [40, 40, 200])]);
  await expect(page.getByRole('img', { name: 'second.png' })).toBeVisible();
  await expect(stage).not.toHaveAttribute('aria-busy', 'true');
  await expect(told).toHaveCount(1);
});
