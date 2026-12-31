import type { Page } from '@playwright/test';

import { expect, test, ui } from '../../fixtures';
import { addLayer, call, exported, newCanvas, start } from '../agent';
import { idle, isSaved } from '../models/kept';
import { keptOf } from './on-disk';

/*
 * A work is written as its assets, its layers, then its record. A save the
 * window's closing cut between the last two leaves layers that draw pixels
 * the record doesn't name yet: opened again, they are drawn all the same.
 */

test.use({ diskProfile: true });

type Kept = {
  assets: string[];
  history?: { past: { assets: string[] } };
};

/** The record as it was before the last save's pixels: none named, or named as its history's alone. */
const recordBefore = (page: Page, photoId: string, asPast: boolean) =>
  page.evaluate(
    async ([id, asPast]) => {
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works');
      const folder = await works.getDirectoryHandle(id);
      const file = await folder.getFileHandle('work.json');
      const record = JSON.parse(await (await file.getFile()).text()) as Kept;
      const named = record.assets.length;
      if (!asPast) record.assets = [];
      else if (record.history) record.history.past.assets = record.assets;
      const writable = await file.createWritable();
      await writable.write(JSON.stringify(record));
      await writable.close();
      return named;
    },
    [photoId, asPast] as const,
  );

for (const asPast of [false, true]) {
  test(`pixels a cut save left ${asPast ? 'named as its history’s' : 'unnamed'} are drawn when the work opens again`, async ({
    page,
  }) => {
    await start(page);
    const photoId = await newCanvas(page, 200, 100);
    const { stepId } = await addLayer(page, 'layer:shape', {
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
    });
    await call(page, 'layer', {
      photoId,
      id: stepId,
      action: 'rasterize',
      name: null,
      with: null,
    });
    await idle(page);
    const { bytes } = await exported(page, { photoId });
    await expect.poll(() => isSaved(page), { timeout: 30_000 }).toBe(true);
    const files = Object.keys(await keptOf(page, photoId));
    expect(files.some((name) => name.startsWith('assets/'))).toBe(true);

    expect(await recordBefore(page, photoId, asPast)).toBeGreaterThan(0);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await idle(page);
    const again = await exported(page, { photoId });
    expect(Buffer.compare(again.bytes, bytes)).toBe(0);
  });
}
