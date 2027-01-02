import type { Page } from '@playwright/test';

import { exported } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openPhotoCount,
  test,
} from '../fixtures';
import { hidePhoto, libraryOf } from '../home/library';
import { apart, isAsShown, smallOf } from '../screens/small-pictures';
import {
  askedToMerge,
  drawShots,
  importShots,
  mergedToast,
  mergeOf,
  type Shot,
} from './merge-shots';

/*
 * Several shots merged into a new photo (docs/build/items/S-35.md): what
 * the dialog shows is what is made, the new photo keeps its own pixels
 * whatever becomes of the shots, and they stay as they were.
 */

// The files imported are found again when they are merged.
test.use({ diskProfile: true });
// Merges take every core there is, several tests at once.
test.describe.configure({ timeout: 120_000 });

const BRACKET: Shot[] = [
  { name: 'b-1.png', stops: -2, passer: 0.15 },
  { name: 'b-2.png', stops: 0, passer: 0.45 },
  { name: 'b-3.png', stops: 2, passer: 0.75 },
];

/** The works kept on the device: each one's record. */
const works = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('works');
    const found: Record<string, unknown>[] = [];
    for await (const [name, handle] of folder as unknown as AsyncIterable<
      [string, FileSystemDirectoryHandle]
    >) {
      if (handle.kind !== 'directory' || !/^[0-9a-f-]{36}$/.test(name))
        continue;
      const file = await (await handle.getFileHandle('work.json')).getFile();
      found.push(JSON.parse(await file.text()));
    }
    return found as {
      id: string;
      name: string;
      updatedAt: number;
      width: number;
      height: number;
      source: { kind: string; asset?: string };
      assets: string[];
    }[];
  });

const madeOf = async (page: Page) => {
  const made = (await works(page)).find(({ source }) => source.kind === 'made');
  if (!made) throw new Error('nothing was merged');
  return made;
};

/** Opens the merged photo from the toast that says it is there. */
async function openMerged(page: Page) {
  await mergedToast(page).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('main').first()).toBeVisible();
  await expect.poll(() => openPhotoCount(page)).toBe(1);
}

test('a bracket is told for one; what is shown is what is made, who passed by there once, and the shots stay as they were', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, BRACKET);
  const before = await works(page);
  const merge = await askedToMerge(page);
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'hdr');
  await expect(merge.kind('HDR')).toHaveAttribute('aria-pressed', 'true');
  // Lined up on the middle exposure.
  await expect(merge.shot('b-2.png')).toHaveAttribute('data-reference', '');
  await expect(merge.view).toContainText('3 photos · 720 × 480');

  // Where the others show who passed by, they are left out: red is laid there.
  const clean = await smallOf(page, merge.picture);
  await merge.dialog
    .getByRole('switch', { name: 'Show what is removed' })
    .click();
  await merge.ready();
  expect(apart(clean, await smallOf(page, merge.picture)).far).toBeGreaterThan(
    0.01,
  );
  await merge.dialog
    .getByRole('switch', { name: 'Show what is removed' })
    .click();
  await merge.ready();
  const shown = await smallOf(page, merge.picture);
  await merge.merge();
  await expect(mergedToast(page)).toContainText('b-2-HDR.png', {
    timeout: 60_000,
  });
  // On Home, first, and nothing was opened for it.
  expect(await openPhotoCount(page)).toBe(0);
  await expect(libraryOf(page).cells).toHaveCount(4);
  const after = await works(page);
  for (const work of before) {
    expect(after.find(({ id }) => id === work.id)).toEqual(work);
  }
  const made = await madeOf(page);
  expect(made).toMatchObject({ name: 'b-2-HDR.png', width: 720, height: 480 });
  expect(made.source).toMatchObject({
    kind: 'made',
    merged: { kind: 'hdr', settings: { ghosts: 'medium' } },
  });
  expect(made.assets).toEqual([made.source.asset]);

  await openMerged(page);
  const { bytes } = await exported(page);
  await isAsShown(page, shown, bytes);
  // One passer-by in red, where the middle shot has them, not three faint ones.
  const red = await page.evaluate(async (base64) => {
    const picture = await createImageBitmap(
      new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]),
    );
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.drawImage(picture, 0, 0);
    return [0.15, 0.45, 0.75].map((at) => {
      const { data } = context.getImageData(
        at * picture.width + 10,
        picture.height * 0.4,
        30,
        100,
      );
      let more = 0;
      for (let i = 0; i < data.length; i += 4) {
        more += data[i] - (data[i + 1] + data[i + 2]) / 2;
      }
      return more / (data.length / 4);
    });
  }, bytes.toString('base64'));
  expect(red[1]).toBeGreaterThan(90);
  expect(red[0]).toBeLessThan(25);
  expect(red[2]).toBeLessThan(25);
});

test('the merged photo opens the same with its shots gone, in a new window and from a project file', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, BRACKET);
  const merge = await askedToMerge(page);
  await merge.ready();
  await merge.merge();
  await expect(mergedToast(page)).toBeVisible({ timeout: 60_000 });
  await openMerged(page);
  const first = await exported(page);
  const project = await exported(page, { format: 'project' });

  await page.goBack();
  const { press } = libraryOf(page);
  // The three are still picked: they go together.
  await press('b-1.png').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Recent' }).click();
  for (const { name } of BRACKET) await hidePhoto(page, name, true);
  await expect(libraryOf(page).cells).toHaveCount(1);
  await page.reload();
  // No worker of a merge is there to work anything out again.
  await press('b-2-HDR.png').dblclick();
  await expect.poll(() => openPhotoCount(page)).toBe(1);
  const again = await exported(page);
  expect(
    apartOf(await whole(page, first.bytes), await whole(page, again.bytes)),
  ).toBe(0);
  expect(
    page.workers().filter((each) => each.url().includes('merge')),
  ).toHaveLength(0);

  await page.goBack();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a photo' }).first().click();
  await (await chooser).setFiles([
    {
      name: project.name,
      mimeType: project.mimeType,
      buffer: project.bytes,
    },
  ]);
  await expect(page.getByRole('main').first()).toBeVisible();
  await expect.poll(() => openPhotoCount(page)).toBe(2);
  const carried = await exported(page);
  expect(
    apartOf(await whole(page, first.bytes), await whole(page, carried.bytes)),
  ).toBe(0);
});

/** Every pixel of a file. */
const whole = (page: Page, file: Buffer) => smallOf(page, file, 720, 480);
const apartOf = (a: number[], b: number[]) => apart(a, b).mean;

test('a panorama is told for one; the photo of another place is named, and left out by a press', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, [
    { name: 'p-1.png', x: 0, width: 640 },
    { name: 'p-2.png', x: 320, width: 640 },
    { name: 'p-3.png', x: 640, width: 640 },
    { name: 'p-4.png', x: 960, width: 640 },
    { name: 'q-other.png', width: 640, elsewhere: true },
  ]);
  const merge = await askedToMerge(page);
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'panorama');
  await expect(merge.view).toContainText('q-other.png');
  await expect(merge.view).toContainText('shows nothing the others do');
  await expect(merge.shot('q-other.png')).toHaveAttribute('data-lost', '');
  await merge.shot('q-other.png').click();
  await expect(merge.shot('q-other.png')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await merge.ready();
  await expect(merge.view).toContainText(/4 photos · 1\d{3} × 4\d\d/);

  await merge.choose('Ragged edges', 'Leave clear');
  await merge.ready();
  const shown = await smallOf(page, merge.picture);
  await merge.merge();
  await expect(mergedToast(page)).toContainText('-Pano.png', {
    timeout: 60_000,
  });
  const { width, height } = await madeOf(page);
  expect(width).toBeGreaterThan(1570);
  expect(width).toBeLessThan(1640);
  expect(height).toBeLessThan(500);
  await openMerged(page);
  await isAsShown(page, shown, (await exported(page)).bytes);
});

test('focus and one over another: the sharp halves of both, and nobody passing by', async ({
  page,
}) => {
  await page.goto('/');
  const [left, right, sharp] = await drawShots(page, [
    { name: 'l.png', sharp: 'left' },
    { name: 'r.png', sharp: 'right' },
    { name: 'all.png' },
  ]);
  await importShots(page, [
    { name: 'l.png', sharp: 'left' },
    { name: 'r.png', sharp: 'right' },
  ]);
  const merge = await askedToMerge(page);
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'focus');
  await merge.merge();
  await expect(mergedToast(page)).toBeVisible({ timeout: 60_000 });
  await openMerged(page);
  const made = await whole(page, (await exported(page)).bytes);
  const truth = await whole(page, sharp.bytes);
  const off = apart(made, truth).mean;
  for (const shot of [left, right]) {
    expect(off).toBeLessThan(
      apart(await whole(page, shot.bytes), truth).mean / 2,
    );
  }
});

test('one over another by the median: who passed by is gone, and it is merged again as it was', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, [
    { name: 's-1.png', passer: 0.1 },
    { name: 's-2.png', passer: 0.4 },
    { name: 's-3.png', passer: 0.7 },
  ]);
  const merge = await askedToMerge(page);
  await merge.ready();
  await merge.kind('One over another').click();
  await merge.ready();
  await merge.dialog
    .getByRole('switch', { name: 'Line them up first' })
    .click();
  await merge.ready();
  await merge.merge();
  await expect(mergedToast(page)).toContainText('s-1-Stack.png', {
    timeout: 60_000,
  });
  await openMerged(page);
  const [empty] = await drawShots(page, [{ name: 'empty.png' }]);
  expect(
    apart(
      await whole(page, (await exported(page)).bytes),
      await whole(page, empty.bytes),
    ).mean,
  ).toBeLessThan(0.05);

  // The same photos and settings, from the photo itself.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Merge again…' }).click();
  const again = mergeOf(page);
  await expect(again.dialog).toContainText('Merge again');
  await again.ready();
  await expect(again.view).toHaveAttribute('data-merge-view', 'stack');
  await expect(again.shots).toHaveCount(3);
  await expect(
    again.dialog.getByRole('switch', { name: 'Line them up first' }),
  ).not.toBeChecked();
  // Made from the editor, it is among the open photos, the one shown in front.
  await again.choose('Of all of them', 'Darken');
  await again.ready();
  await again.merge();
  await expect(mergedToast(page).last()).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => openPhotoCount(page)).toBe(2);
});

test('stopped, it leaves nothing; a photo that can’t be read is named and the rest merged', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, BRACKET);
  const merge = await askedToMerge(page);
  await merge.ready();
  await merge.merge();
  await page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'Merging photos…' })
    .getByRole('button', { name: 'Stop' })
    // At once, still coming in: a fast merge is over by the time it rests.
    .dispatchEvent('click');
  await expect(
    page.locator('[data-slot="toast"]').filter({ hasText: 'Merging photos…' }),
  ).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(mergedToast(page)).toHaveCount(0);
  await expect(libraryOf(page).cells).toHaveCount(3);
  expect(await works(page)).toHaveLength(3);

  await hidePhoto(page, 'b-3.png', true);
  const again = await askedToMerge(page);
  await again.ready();
  await expect(again.shots).toHaveCount(2);
  await expect(again.view).toContainText('Left out: b-3.png: Its file isn’t');
  await again.merge();
  await expect(mergedToast(page)).toBeVisible({ timeout: 60_000 });
  expect((await madeOf(page)).source).toMatchObject({
    merged: { kind: 'hdr' },
  });
});

test('nothing is cut or pokes out with the longest names, in Korean and in the dark too', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(
    page,
    BRACKET.map((shot, i) => ({ ...shot, name: `${i}-${LONG_NAME}` })),
  );
  for (const [path, dark] of [
    ['/', false],
    ['/ko', true],
  ] as const) {
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.goto(path);
    await expect(libraryOf(page).cells.first()).toBeVisible();
    await page.locator('[data-photo-press]').first().focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Shift+ControlOrMeta+m');
    const { dialog, view, stage } = mergeOf(page);
    await expect(stage).toHaveAttribute('aria-busy', 'false', {
      timeout: 60_000,
    });
    const kinds = dialog.locator('[data-slot="toggle-group-item"]');
    for (const [i, kind] of [
      'hdr',
      'panorama',
      'hdr-panorama',
      'focus',
      'stack',
    ].entries()) {
      await kinds.nth(i).click();
      await expect(view).toHaveAttribute('data-merge-view', kind);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `${path} ${kind}`);
    }
  }
});

test('an agent’s merge_photos makes the very photo the dialog does', async ({
  page,
}) => {
  await page.goto('/');
  await importShots(page, BRACKET);
  const merge = await askedToMerge(page);
  await merge.ready();
  await merge.merge();
  await expect(mergedToast(page)).toBeVisible({ timeout: 60_000 });
  const mine = await madeOf(page);
  const of = (await works(page))
    .filter(({ source }) => source.kind === 'file')
    .map(({ id }) => id);
  const result = await callTool(
    page,
    'merge_photos',
    { photoIds: of, kind: null, reference: null, settings: null },
    'propose',
  );
  expect(result.isError).toBeFalsy();
  const made = JSON.parse(result.text) as { photoId: string; kind: string };
  expect(made).toMatchObject({
    kind: 'hdr',
    name: 'b-2-HDR.png',
    width: 720,
    height: 480,
    leftOut: [],
  });
  const pixels = (id: string) =>
    page.evaluate(async (id) => {
      const root = await navigator.storage.getDirectory();
      const folder = await (
        await root.getDirectoryHandle('works')
      ).getDirectoryHandle(id);
      const record = JSON.parse(
        await (
          await (await folder.getFileHandle('work.json')).getFile()
        ).text(),
      );
      const assets = await folder.getDirectoryHandle('assets');
      const file = await (
        await assets.getFileHandle(record.source.asset)
      ).getFile();
      const digest = await crypto.subtle.digest(
        'SHA-256',
        await file.arrayBuffer(),
      );
      return [...new Uint8Array(digest)].join();
    }, id);
  expect(await pixels(made.photoId)).toBe(await pixels(mine.id));
});
