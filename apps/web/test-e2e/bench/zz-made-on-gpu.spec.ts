import { writeFileSync } from 'node:fs';

import { addLayer, call, exported, start } from '../engine/agent';
import { scene } from '../engine/every-model';
import { idle, savedProject } from '../engine/kept';
import { openFromDisk } from '../engine/on-disk';
import { test } from '../fixtures';

/* One time only (docs/build/items/S-37.md): a project made with the real models on a Mac's GPU, to be opened where there is none. */
test.use({ diskProfile: true });
test('a project made with the real models', async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await start(page);
  const gpu = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return adapter ? JSON.stringify(adapter.info?.vendor ?? 'yes') : null;
  });
  console.log('GPU', gpu);
  for (const item of [
    'cutout',
    'erase',
    'depth',
    'upscale',
    'sky',
    'colorize',
  ]) {
    const since = Date.now();
    await call(page, 'manage_model', { item, action: 'download' });
    for (;;) {
      const { items } = (await call(page, 'models', {})) as {
        items: { item: string; state: string }[];
      };
      const state = items.find((each) => each.item === item)?.state;
      if (state === 'on this device') break;
      if (Date.now() - since > 600_000) throw new Error(`${item}: ${state}`);
      await page.waitForTimeout(2000);
    }
    console.log(item, 'here after', Date.now() - since);
  }
  const photoId = await openFromDisk(page, scene(1000, 700));
  await idle(page);
  await addLayer(page, 'layer:upscale', { factor: '2' });
  await addLayer(page, 'layer:colorize', { saturation: 10 });
  await addLayer(page, 'layer:inpaint', {
    fill: 'model',
    mask: 'brush',
    maskStrokes: [{ points: [0.1, 0.2, 0.3, 0.2], size: 6, color: '#000000' }],
  });
  await addLayer(page, 'layer:adjust', { exposure: 14, mask: 'subject' });
  await addLayer(page, 'layer:blur', { method: 'depth', radius: 0.6 });
  await page.waitForFunction(
    () => !document.querySelector('[aria-busy="true"]'),
    null,
    { timeout: 30 * 60_000 },
  );
  const { bytes } = await exported(page, { photoId });
  writeFileSync('made/mac.png', bytes);
  const project = await savedProject(page);
  writeFileSync('made/mac.toollyst', project.buffer);
});
