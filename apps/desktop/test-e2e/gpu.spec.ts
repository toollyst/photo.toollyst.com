import { expect, openPhotos, solidPhoto, test } from './fixtures';

/*
 * A device with no GPU the engine can use runs the same engine on WebGPU's
 * software adapter (SwiftShader), slower, and is told so once; it is never
 * refused (the user, 2026-10-25; RT-169). On the app's own switches
 * (`electron/gpu.ts`), not a test runner's: Chromium gives the software
 * adapter only when the app asks for it.
 *
 * `PHOTO_DESKTOP_SOFTWARE_GPU` makes SwiftShader the only adapter
 * (`use-webgpu-adapter=swiftshader`), so the GPU request already gets it.
 * No Chromium switch makes that request come back empty while the
 * fallback one still answers (probed on Electron 44: `disable-gpu` turns
 * both off, every `use-webgpu-adapter` value answers both or neither), so
 * the path a GPU-less machine takes (none for the GPU, then the fallback
 * adapter, noted as software) is the engine's Vitest
 * (`gpu-device-open.test.ts`).
 */

test('the app’s own switches give the engine the software adapter', async ({
  page,
}) => {
  const software = await page.evaluate(async () => {
    type Gpu = {
      requestAdapter(options: object): Promise<{
        info: { isFallbackAdapter?: boolean };
      } | null>;
    };
    const { gpu } = navigator as unknown as { gpu?: Gpu };
    const adapter = await gpu?.requestAdapter({ forceFallbackAdapter: true });
    return adapter ? { fallback: adapter.info.isFallbackAdapter } : null;
  });
  expect(software).toEqual({ fallback: true });
});

test('without a GPU the photos are drawn on the software adapter, told once', async ({
  launch,
}) => {
  // A device whose only adapter is the software one.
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
