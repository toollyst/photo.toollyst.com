import type { Page } from '@playwright/test';
import { fill } from '../color/develop';
import { call } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { layered } from '../engine/layered';
import {
  answersSaved,
  idle,
  reopened,
  savedProject,
} from '../engine/models/kept';
import { expect, openWithPicker, settle, stubAgPsd, test } from '../fixtures';
import { openGroup, put } from '../screens/column';
import {
  bytesOf,
  colorsIn,
  drawnNow,
  fields,
  holdBefore,
  lookOn,
  nowOn,
} from './compare';

/*
 * The photo as it was opened is the file's own picture however often it is
 * opened again (docs/build/items/S-18.md, criterion 1), not the photo as
 * this visit found it.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 90_000 });

/** The photo as it was opened, as the key shows it. */
async function before<T>(page: Page, read: (page: Page) => Promise<T>) {
  await drawnNow(page);
  await holdBefore(page);
  const seen = await read(page);
  await page.keyboard.up('Backslash');
  await expect(lookOn(page)).toHaveCount(0);
  return seen;
}

const pixels = (page: Page) => bytesOf(lookOn(page).locator('canvas').last());

const selectPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

test('a photo cropped and set, its work opened again, and its project', async ({
  page,
}) => {
  await page.goto('/');
  const photoId = await openFromDisk(page, await fields(page));
  await settle(page);
  await put(page, 'layer:crop', {
    area: { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
  });
  await selectPhoto(page);
  await drawnNow(page);
  const cropped = await bytesOf(nowOn(page));
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 50);
  await put(page, 'layer:shape');
  await selectPhoto(page);
  expect(await before(page, pixels)).toBe(cropped);
  await answersSaved(page, photoId, 0);
  const project = await savedProject(page);

  await reopened(page);
  expect(await before(page, pixels)).toBe(cropped);
  await page.goto('/');
  await openWithPicker(page, [project]);
  await idle(page);
  expect(await before(page, pixels)).toBe(cropped);
});

test('a layered file: with the layers it came with, changed and opened again', async ({
  page,
}) => {
  const RED = [255, 0, 0, 255];
  const BLUE = [0, 0, 255, 255];
  const GREEN = [0, 255, 0, 255];
  const places: [number, number][] = [
    [0.1, 0.2],
    [0.6, 0.6],
  ];
  const seen = (page: Page) =>
    colorsIn(lookOn(page).locator('canvas').last(), places);
  await stubAgPsd(page);
  await page.goto('/');
  const photoId = await openFromDisk(page, layered());
  await idle(page);
  await put(page, 'layer:fill', { color: '#00ff00' });
  await drawnNow(page);
  expect(await colorsIn(nowOn(page), places)).toEqual([GREEN, GREEN]);
  expect(await before(page, seen)).toEqual([RED, BLUE]);
  await answersSaved(page, photoId, 0);
  const project = await savedProject(page);
  await reopened(page);
  expect(await colorsIn(nowOn(page), places)).toEqual([GREEN, GREEN]);
  expect(await before(page, seen)).toEqual([RED, BLUE]);
  await page.goto('/');
  await openWithPicker(page, [project]);
  await idle(page);
  expect(await before(page, seen)).toEqual([RED, BLUE]);
});
