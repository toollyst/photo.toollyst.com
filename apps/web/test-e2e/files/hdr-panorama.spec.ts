import type { Page } from '@playwright/test';

import { call, type Exported, exported, openImage } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { askedToMerge, drawShots, importShots, type Shot } from './merge-shots';

/*
 * Places beside each other, each at three exposures, merged at once
 * (docs/build/items/N-30.md): the brackets are found, and what is made is
 * what merging each and then joining them makes.
 */

// Merges take every core there is, several tests at once.
test.describe.configure({ timeout: 120_000 });

const NINE: Shot[] = [0, 260, 520].flatMap((x, place) =>
  [0, -2, 2].map((stops, k) => ({
    name: `p-${place + 1}${k + 1}.png`,
    x: 150 + x,
    stops,
  })),
);

/** How far two files' pictures are apart, a channel: the most, and the mean; null when their sizes are. */
const between = (page: Page, a: Exported, b: Exported) =>
  page.evaluate(
    async ([one, other]) => {
      const [first, second] = await Promise.all(
        [one, other].map(async (base64) => {
          const picture = await createImageBitmap(
            new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]),
          );
          const canvas = new OffscreenCanvas(picture.width, picture.height);
          const context = canvas.getContext(
            '2d',
          ) as OffscreenCanvasRenderingContext2D;
          context.drawImage(picture, 0, 0);
          return context.getImageData(0, 0, picture.width, picture.height);
        }),
      );
      if (first.width !== second.width || first.height !== second.height) {
        return null;
      }
      let most = 0;
      for (let i = 0; i < first.data.length; i++) {
        most = Math.max(most, Math.abs(first.data[i] - second.data[i]));
      }
      return most;
    },
    [a.base64, b.base64],
  );

test('nine shots of three places are told for an HDR panorama, and shown joined', async ({
  page,
}) => {
  // Nine photos are merged twice, on a machine with no GPU.
  test.setTimeout(120_000);
  await page.goto('/');
  await importShots(page, NINE);
  const merge = await askedToMerge(page);
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'hdr-panorama');
  await expect(merge.kind('HDR panorama')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Wider than a shot, about as high; all nine are in it.
  const text = (await merge.view.textContent()) ?? '';
  const [, count, width, height] =
    text.match(/(\d+) photos · (\d+) × (\d+)/)?.map(Number) ?? [];
  expect(count).toBe(9);
  expect(width).toBeGreaterThan(1000);
  expect(height).toBeGreaterThan(400);
  // Both what moved and how it is laid flat can be set.
  await merge.choose('Ragged edges', 'Leave clear');
  await merge.choose('Remove ghosts', 'Off');
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'hdr-panorama');
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
});

test('it is what merging each bracket and then joining them makes', async ({
  page,
}) => {
  await page.goto('/');
  const ids: string[] = [];
  for (const { name, bytes } of await drawShots(page, NINE)) {
    ids.push(
      await openImage(page, { name, mimeType: 'image/png', buffer: bytes }),
    );
  }
  const merged = (photoIds: string[], kind: string | null) =>
    call(page, 'merge_photos', {
      photoIds,
      kind,
      reference: null,
      settings: null,
    });
  const once = await merged(ids, null);
  expect(once).toMatchObject({ kind: 'hdr-panorama', leftOut: [] });
  const places: string[] = [];
  for (const from of [0, 3, 6]) {
    const made = await merged(ids.slice(from, from + 3), 'hdr');
    places.push(made.photoId as string);
  }
  const joined = await merged(places, 'panorama');
  const files = [];
  for (const { photoId } of [once, joined]) {
    files.push(await exported(page, { photoId: photoId as string }));
  }
  expect(await between(page, files[0], files[1])).toBe(0);
});
