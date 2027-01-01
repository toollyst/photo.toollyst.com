import type { Page } from '@playwright/test';

import { crc32, expect, notBusy, type TestFile, ui } from '../../fixtures';
import { addLayer, call, exported } from '../agent';
import { keptOf, keptText, openFromDisk } from '../files/on-disk';
import { type EveryModel, scene } from './every-model';

/*
 * A photo with what models answered for it, made, kept and opened again:
 * its work, and the project file the person saves (S-36).
 */

/** Nothing is at work, for whoever looks at the stage. The widest fill takes three quarters of a minute on a machine with no GPU. */
export const idle = (page: Page) =>
  notBusy(page, {
    timeout: 90_000,
  });

/** The layers that couldn't be drawn, as an agent reads the photo. */
export const failing = async (page: Page, photoId: string | null) =>
  (await call(page, 'get_photo', { photoId, detail: null })).failed ?? [];

/** The scene opened from the disk (after `other`, a second one) with `made` done to it, all drawn; its file, and how often each model ran. */
export async function drawn(
  page: Page,
  { runs }: EveryModel,
  [width, height]: readonly [number, number],
  made: (page: Page, photoId: string, other: string) => Promise<unknown>,
  { other = false } = {},
) {
  const second = other
    ? await openFromDisk(page, scene(900, 600, 'other.png'))
    : '';
  if (other) await call(page, 'show', { what: 'home', photoId: null });
  const photoId = await openFromDisk(page, scene(width, height));
  await idle(page);
  await made(page, photoId, second);
  await idle(page);
  expect(await failing(page, photoId)).toEqual([]);
  const { bytes } = await exported(page, { photoId });
  return { photoId, bytes, runs: { ...runs } };
}

/**
 * A picture put on a layer of its own (`layerId`), as one brought from a
 * file is: its pixels the photo's own (`stepId`), whatever becomes of the
 * photo it came from.
 */
export async function pictureOn(
  page: Page,
  photoId: string,
  from: string,
  placement: Record<string, number>,
) {
  const values = { photos: [from], placement };
  const { stepId, layerId } = await addLayer(
    page,
    'layer:image',
    values,
    null,
    photoId,
  );
  await call(page, 'layer', {
    photoId,
    id: stepId,
    action: 'rasterize',
    name: null,
    with: null,
  });
  const { layers } = (await call(page, 'get_photo', {
    photoId,
    detail: null,
  })) as { layers: { groupId?: string; contains?: { stepId: string }[] }[] };
  const on = layers.find(({ groupId }) => groupId === layerId);
  const kept = on?.contains?.at(-1)?.stepId;
  if (!kept) throw new Error(`No picture on it: ${JSON.stringify(layers)}`);
  return { stepId: kept, layerId: layerId as string };
}

type Listed = { key: string; now?: Record<string, number> };

/** Whether the page would go without asking: nothing is left to write, by the app's own word. */
export const isSaved = (page: Page) =>
  page.evaluate(() => {
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    return !leaving.defaultPrevented;
  });

/** A work's answers once all its layers use are written and each is said to hold in it: their sizes, by key. */
export async function answersSaved(
  page: Page,
  photoId: string,
  least: number,
): Promise<Record<string, number>> {
  const read = async (): Promise<Record<string, number>> => {
    if (!(await isSaved(page))) return {};
    const text = await keptText(page, photoId, 'work.json');
    const { answers } = JSON.parse(text || '{}') as {
      answers?: { document: Record<string, { more?: Listed[] }> };
    };
    const listed = Object.values(answers?.document ?? {}).flatMap(
      ({ more = [] }) => more,
    );
    // A folder being written may change as it is read.
    const files = await keptOf(page, photoId).catch(() => null);
    if (!files || listed.some(({ now }) => !now)) return {};
    const sizes = listed.map(({ key }) => [key, files[`answers/${key}`]]);
    return sizes.every(([, size]) => size) ? Object.fromEntries(sizes) : {};
  };
  await expect
    .poll(async () => Object.keys(await read()).length, { timeout: 20_000 })
    .toBeGreaterThanOrEqual(least);
  return read();
}

/** The work's own address opened again, as the app is started again. */
export async function reopened(page: Page) {
  await page.reload();
  await page.waitForFunction(() => '__photoE2E' in window);
  await expect(ui(page).stage).toBeVisible({ timeout: 20_000 });
  await idle(page);
}

/** The project file the person saves of the photo that shows, by Export. */
export async function savedProject(page: Page): Promise<TestFile> {
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('radio', { name: /^Project/ }).click();
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await saved.createReadStream()) {
    chunks.push(chunk as Buffer);
  }
  await page.keyboard.press('Escape');
  return { name: 'mine.toollyst', mimeType: '', buffer: Buffer.concat(chunks) };
}

/** Files as a ZIP that stores them, as a project file does. */
export function zipped(files: { name: string; bytes: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const listing: Buffer[] = [];
  let at = 0;
  for (const { name, bytes } of files) {
    const path = Buffer.from(name, 'utf8');
    const said = Buffer.alloc(26);
    said.writeUInt16LE(20, 0);
    said.writeUInt16LE(0x800, 2);
    said.writeUInt32LE(crc32(bytes), 10);
    said.writeUInt32LE(bytes.length, 14);
    said.writeUInt32LE(bytes.length, 18);
    said.writeUInt16LE(path.length, 22);
    const local = Buffer.from([0x50, 0x4b, 3, 4]);
    parts.push(local, said, path, bytes);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    const entry = Buffer.from([0x50, 0x4b, 1, 2, 20, 0]);
    listing.push(entry, said, place, path);
    at += 4 + said.length + path.length + bytes.length;
  }
  const list = Buffer.concat(listing);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
