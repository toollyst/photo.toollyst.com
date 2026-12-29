import type { Page } from '@playwright/test';

import { expect, test, ui } from '../fixtures';
import { historyOf, openHistory } from '../history';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  newCanvas,
  start,
  undo,
  unzip,
} from './agent';
import { startWithEveryModel } from './every-model';
import {
  drawn,
  failing,
  idle,
  isSaved,
  pictureOn,
  reopened,
  savedProject,
} from './kept';
import { keptOf, keptText } from './on-disk';

/*
 * A photo's history goes on after its work was closed and opened again
 * (docs/build/items/S-38.md): the same list, the same pictures at each
 * edit, to the byte, and no model run for them; and it goes when asked.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 150_000 });

type Entry = { entryId: string; did: string; undone?: true; left?: unknown };
type Listed = { count: number; done: number; entries: Entry[] };

const list = async (page: Page, photoId: string) =>
  (await call(page, 'history', {
    photoId,
    action: 'list',
    limit: 1000,
  })) as unknown as Listed;

const go = (page: Page, photoId: string, entryId: string | null) =>
  call(page, 'history', { photoId, action: 'go', entryId });

/** The picture with each of these edits the last. */
async function picturesAt(
  page: Page,
  photoId: string,
  entries: readonly string[],
) {
  const pictures: Buffer[] = [];
  for (const entryId of entries) {
    await go(page, photoId, entryId);
    await idle(page);
    expect(await failing(page, photoId)).toEqual([]);
    pictures.push((await exported(page, { photoId })).bytes);
  }
  return pictures;
}

const saved = (page: Page) =>
  expect.poll(() => isSaved(page), { timeout: 30_000 }).toBe(true);

test('a hundred edits, forty undone: opened again, every one is there, with its picture and no model run', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(
    page,
    model,
    [900, 600],
    async (page, photoId, other) => {
      const { stepId: noise } = await addLayer(page, 'layer:denoise', {
        strength: 60,
      });
      await idle(page);
      await addLayer(page, 'layer:adjust', { mask: 'subject', exposure: 20 });
      await idle(page);
      // Pixels made of a layer, and the layer gone again.
      const { layerId } = await pictureOn(page, photoId, other, {
        x: 0.1,
        y: 0.1,
        width: 0.3,
        height: 0.3,
        rotation: 0,
      });
      await idle(page);
      await call(page, 'remove', { photoId, id: layerId });
      // One way tried, and left for another.
      await call(page, 'remove', { photoId, id: noise });
      await idle(page);
      await undo(page, photoId);
      await call(page, 'snapshots', {
        photoId,
        action: 'paint',
        strokes: [{ points: [0.6, 0.6, 0.9, 0.7], size: 20 }],
      });
      await idle(page);
      const { stepId: tone } = await addLayer(page, 'layer:adjust', {
        exposure: 5,
      });
      const { count } = await list(page, photoId);
      for (let n = count; n < 100; n++) {
        await call(page, 'set_values', {
          photoId,
          stepId: tone,
          values: { exposure: (n * 7) % 60, contrast: n % 40 },
          props: null,
        });
      }
    },
    { other: true },
  );
  const all = await list(page, photoId);
  expect(all).toMatchObject({ count: 100, done: 100 });
  // The picture put on, made pixels, and gone; painted back to how it opened; far on; the end.
  const ids = [2, 3, 4, 5, 55, 99].map((n) => all.entries[n].entryId);
  const pictures = await picturesAt(page, photoId, ids);
  const others = new Set(pictures.map((each) => each.toString('base64')));
  // Made pixels, it looks as it did.
  expect(others.size).toBe(ids.length - 1);
  await go(page, photoId, all.entries[59].entryId);
  await idle(page);
  const before = await list(page, photoId);
  expect(before).toMatchObject({ count: 100, done: 60 });
  expect(before.entries.filter(({ left }) => left)).toHaveLength(1);
  const file = await savedProject(page);
  await saved(page);
  const runs = { ...model.runs };

  await reopened(page);
  expect(await list(page, photoId)).toEqual(before);
  await openHistory(page);
  await expect(historyOf(page).now).toBeVisible();
  // Two back and one forward, as a person presses them.
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await list(page, photoId)).toMatchObject({ done: 59 });
  const again = await picturesAt(page, photoId, ids);
  for (const [n, bytes] of again.entries()) {
    expect(Buffer.compare(bytes, pictures[n]), ids[n]).toBe(0);
  }
  expect(model.runs).toEqual(runs);

  // None of it is in what is handed to another.
  const text = unzip(file.buffer)
    .filter(({ name }) => name.endsWith('.json'))
    .map(({ bytes }) => bytes.toString())
    .join();
  expect(text).not.toContain('"before"');
  expect(text).not.toContain(all.entries[50].entryId);
});

test('let go of, the photo stays and what only its history had leaves the device; taken back, it is all there', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId, bytes } = await drawn(
    page,
    model,
    [900, 600],
    async (page, photoId) => {
      const { stepId } = await addLayer(page, 'layer:denoise', {
        strength: 60,
      });
      await idle(page);
      await call(page, 'remove', { photoId, id: stepId });
      await addLayer(page, 'layer:adjust', { exposure: 20 });
    },
  );
  const answers = async () =>
    Object.entries(await keptOf(page, photoId).catch(() => ({}))).filter(
      ([name, size]) => name.startsWith('answers/') && size > 0,
    ).length;
  await expect.poll(answers).toBeGreaterThan(0);
  const { history, entries, now } = historyOf(page);
  const clear = async () => {
    await openHistory(page);
    await history
      .getByRole('button', { name: 'More about the history' })
      .click();
    await page.getByRole('menuitem', { name: 'Clear the history' }).click();
    await expect(entries.getByRole('listitem')).toHaveCount(1);
    await expect(now).toHaveText('As it is now');
  };
  await clear();
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(entries.getByRole('listitem')).toHaveCount(4);
  expect(await answers()).toBeGreaterThan(0);

  await clear();
  // It goes as the notice does, or as the photo closes.
  await call(page, 'close_photo', { photoId });
  await expect.poll(answers, { timeout: 20_000 }).toBe(0);
  await call(page, 'open_recent', { workId: photoId });
  await expect(ui(page).stage).toBeVisible();
  await idle(page);
  expect(await list(page, photoId)).toMatchObject({ count: 0 });
  expect(Buffer.compare((await exported(page, { photoId })).bytes, bytes)).toBe(
    0,
  );
  const kept = JSON.parse((await keptText(page, photoId, 'work.json')) ?? '{}');
  expect(kept.history).toEqual({
    files: [],
    past: { assets: [], answers: [] },
    cut: true,
  });
});

test('Settings lets go of every work’s, open or not, once asked', async ({
  page,
}) => {
  await start(page);
  const work = async () => {
    const id = await newCanvas(page, 200, 100);
    await addLayer(page, 'layer:fill', { color: '#ff0000' });
    await addLayer(page, 'layer:fill', { color: '#00ff00' });
    await saved(page);
    return id;
  };
  const closed = await work();
  await call(page, 'close_photo', { photoId: closed });
  const open = await work();
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('tab', { name: 'Your work' }).click();
  await dialog.getByRole('button', { name: 'Clear…' }).click();
  const asks = page.getByRole('alertdialog');
  await expect(asks).toContainText('Clear the history of all your work?');
  await asks.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Clear…' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await list(page, open)).toMatchObject({ count: 0 });
  await call(page, 'open_recent', { workId: closed });
  await idle(page);
  expect(await list(page, closed)).toMatchObject({ count: 0 });
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[0, 255, 0]]);
});
