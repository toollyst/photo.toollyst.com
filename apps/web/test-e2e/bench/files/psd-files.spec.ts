import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { exported, paste, start } from '../../engine/agent';
import { callTool, expect, stubAgPsd, test } from '../../fixtures';

/*
 * Photoshop files of a folder opened one after another, and what each
 * looks like here written beside them (docs/build/items/R-01.md): the
 * picture, what was said of what didn't come over, and how long it took.
 * Run by hand:
 *
 *   BENCH=1 PSD_FILES=/a/folder bash scripts/e2e-web.sh bench/files/psd-files --project=bench
 */

const folder = process.env.PSD_FILES ?? '';
const only = new RegExp(process.env.PSD_ONLY ?? '');
/** One of so many runs side by side. */
const [part, of] = (process.env.PSD_PART ?? '0/1').split('/').map(Number);

test('every file of the folder', async ({ page }) => {
  test.skip(!folder);
  test.setTimeout(3_600_000);
  const files = readdirSync(folder)
    .filter((name) => /\.ps[db]$/i.test(name) && only.test(name))
    .sort()
    .filter((_, i) => i % of === part);
  await stubAgPsd(page);
  await start(page);
  const open = async () =>
    (
      (await callTool(page, 'list_photos', {}, 'ask')).data.photos as {
        photoId: string;
      }[]
    ).map(({ photoId }) => photoId);
  for (const name of files) {
    const before = await open();
    const since = Date.now();
    // Nothing of an earlier run is taken for this one's.
    rmSync(join(folder, `${name}.ours.png`), { force: true });
    await paste(page, [
      {
        name,
        mimeType: 'image/vnd.adobe.photoshop',
        buffer: readFileSync(join(folder, name)),
      },
    ]);
    const toasts = page.locator('[data-slot="toast"]');
    const words = async () =>
      (await toasts.allInnerTexts()).map((text) => text.replaceAll('\n', ' '));
    let photoId: string | undefined;
    let said: string[] = [];
    for (let tries = 0; tries < 300; tries++) {
      await page.waitForTimeout(100);
      said = await words();
      // It is there, with its layers, once nothing says that it is opened.
      if (said.some((text) => /Opening/.test(text))) continue;
      photoId = (await open()).find((id) => !before.includes(id));
      if (photoId || said.length) break;
    }
    // The canvas comes first, then its layers, all at once.
    for (let still = 0, last = ''; photoId && still < 8; ) {
      await page.waitForTimeout(100);
      const { data } = await callTool(
        page,
        'get_photo',
        { photoId, detail: null },
        'ask',
      );
      const now = JSON.stringify(data.layers ?? null);
      const isOpening = (await words()).some((text) => /Opening/.test(text));
      still = now === last && !isOpening ? still + 1 : 0;
      last = now;
    }
    said = await words();
    const told: Record<string, unknown> = { name };
    if (photoId) {
      try {
        // All of the canvas in one picture, not one of each artboard.
        const { data: pages } = await callTool(
          page,
          'artboards',
          { photoId, action: 'list' },
          'auto',
        );
        for (const _ of (pages?.artboards as unknown[]) ?? []) {
          await callTool(
            page,
            'artboards',
            { photoId, action: 'remove', which: 0 },
            'auto',
          );
        }
        const { bytes } = await exported(page, { photoId });
        writeFileSync(join(folder, `${name}.ours.png`), bytes);
        said = await words();
        const { data } = await callTool(
          page,
          'get_photo',
          { photoId, detail: null },
          'ask',
        );
        told.photo = data;
      } catch (error) {
        told.error = String(error);
      }
    }
    told.took = Date.now() - since;
    told.said = said;
    writeFileSync(join(folder, `${name}.json`), JSON.stringify(told, null, 1));
    if (said.length) {
      for (const close of await toasts.getByLabel('Close toast').all()) {
        await close.click({ force: true, timeout: 1000 }).catch(() => {});
      }
      await expect(toasts).toHaveCount(0, { timeout: 15_000 });
    }
    if (photoId) {
      await callTool(page, 'close_photo', { photoId }, 'auto');
    }
  }
});
