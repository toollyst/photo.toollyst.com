import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { type cubeFile, expect, settle, ui } from '../fixtures';
import { openGroup } from '../screens/column';

/*
 * The LUTs the person keeps and the grid they are picked from
 * (docs/build/items/S-13.md), for its tests in any window.
 */

export type Rgb = readonly [number, number, number];
type File = ReturnType<typeof cubeFile>;

/** A 3D `.cube` of a mix of colors, 0–1. */
export function cubeOf(
  mix: (color: Rgb) => Rgb,
  { size = 9, title }: { size?: number; title?: string } = {},
): string {
  const lines = [...(title ? [`TITLE "${title}"`] : []), `LUT_3D_SIZE ${size}`];
  const last = size - 1;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        lines.push(
          mix([r / last, g / last, b / last])
            .map((value) => value.toFixed(6))
            .join(' '),
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Turns each color toward one, keeping how light it was: easy to tell apart. */
export const tinted =
  (tint: Rgb, how = 0.6) =>
  (color: Rgb): Rgb => {
    const light = (color[0] + color[1] + color[2]) / 3;
    return color.map(
      (value, i) => value * (1 - how) + light * tint[i] * how,
    ) as unknown as Rgb;
  };

export const lutFile = (
  name: string,
  mix: (color: Rgb) => Rgb,
  how?: { size?: number; title?: string },
): File => ({
  name: `${name}.cube`,
  mimeType: '',
  buffer: Buffer.from(cubeOf(mix, how)),
});

/** Writes files under a folder, by their paths in it. */
export function folderOf(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** The grid the LUTs or the profiles are in. */
export const gridOf = (page: Page, name: RegExp = /^(LUTs|LUT)$/) =>
  ui(page).column.getByRole('grid', { name });

/** Opens the LUTs from the photo's own group. */
export async function openLuts(page: Page): Promise<Locator> {
  const group = await openGroup(page, 'LUT');
  await group.locator('[data-opens="luts"]').click();
  await expect(gridOf(page)).toBeVisible();
  await settle(page);
  return gridOf(page);
}

/** Puts files among the LUTs with the button, and closes what is said of it (`heard`: leaves that). */
export async function addLuts(
  page: Page,
  files: File[],
  { heard = false } = {},
) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ui(page)
      .column.getByRole('button', { name: /^(Add files|파일 넣기)$/ })
      .click(),
  ]);
  await chooser.setFiles(files);
  await expect(page.locator('[data-slot="toast"]').last()).toContainText('LUT');
  if (!heard) await noNotice(page);
}

/** Puts a folder in with the button. */
export async function addFolder(page: Page, folder: string) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ui(page)
      .column.getByRole('button', { name: /^(Add folder|폴더 넣기)$/ })
      .click(),
  ]);
  await chooser.setFiles(folder);
  await expect(page.locator('[data-slot="toast"]').last()).toContainText('LUT');
  await noNotice(page);
}

/** A LUT's cell; the first of them where it is in several sections. */
export const cellOf = (page: Page, name: string | RegExp) =>
  ui(page)
    .column.getByRole('gridcell', {
      name,
      ...(typeof name === 'string' ? { exact: true } : {}),
    })
    .first();

/** What the stage shows over the photo: the look's key; null when it is the photo. */
export const lookedAt = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector<HTMLElement>('[data-look][data-shown]')
        ?.getAttribute('data-look') ?? null,
  );

/** The color at a place (0–1) of a cell's picture. */
export const cellColor = (cell: Locator, [x, y]: [number, number]) =>
  cell.locator('canvas').evaluate(
    (canvas: HTMLCanvasElement, [x, y]) => [
      ...(canvas
        .getContext('2d')
        ?.getImageData(
          Math.floor(canvas.width * x),
          Math.floor(canvas.height * y),
          1,
          1,
        )
        .data.slice(0, 3) ?? []),
    ],
    [x, y],
  );

/** A LUT's cell with its picture painted. */
export async function painted(page: Page, name: string) {
  const cell = cellOf(page, name);
  await cell.scrollIntoViewIfNeeded();
  await expect(cell.locator('canvas[data-painted]')).toBeVisible();
  return cell;
}

/** The strength on the grid or in the group: its number. */
export const strengthOf = (page: Page) =>
  ui(page).column.getByRole('spinbutton', { name: /^(Strength|세기|강도)$/ });

/** The button of the dock that takes an edit back, off when there is none. */
export const undoButton = (page: Page) =>
  ui(page).dock.getByRole('button', { name: /^(Undo|실행 취소)/ });

/** Moves the mouse onto the middle of an element, in steps as a hand does. */
export async function over(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('not laid out');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 3,
  });
}

/** Closes what the app said: a notice stands over the last cells. */
export async function noNotice(page: Page) {
  await expect(async () => {
    const close = page.locator('[data-slot="toast-close"]').first();
    if (await close.count()) await close.click({ timeout: 1_000 });
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}

/** Counts from now on what holds the window up: its tasks past 50 ms (`longest`). */
export const watchTasks = (page: Page) =>
  page.evaluate(() => {
    const long: number[] = [];
    Object.assign(window, { __long: long });
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) {
        long.push(Math.round(duration));
      }
    }).observe({ entryTypes: ['longtask'] });
  });
/** Those since the last time it was asked, longest first. */
export const longTasks = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __long: number[] }).__long
      .splice(0)
      .sort((a, b) => b - a),
  );

/**
 * Drops LUTs made in the page on the grid: `small` of a 33³ table and
 * `large` of a `side`³ one, each its own. A large one is one part of its
 * file many times over, so making it takes no time.
 */
export const dropMade = (
  page: Page,
  { small, large, side }: { small: number; large: number; side: number },
) =>
  page.evaluate(
    ({ small, large, side }) => {
      const three = (seed: number) =>
        [0, 1, 2]
          .map((i) => (((seed * 7919 + i * 104729) % 1000) / 1000).toFixed(6))
          .join(' ');
      const table = (size: number, seed: number) => {
        const lines = size ** 3;
        const chunk = `${Array.from({ length: 1024 }, (_, i) => three(i + seed)).join('\n')}\n`;
        const whole = Math.floor((lines - 1) / 1024);
        const rest = lines - 1 - whole * 1024;
        return new Blob([
          `LUT_3D_SIZE ${size}\n${three(seed + 5000)}\n`,
          ...Array<string>(whole).fill(chunk),
          chunk.split('\n').slice(0, rest).join('\n'),
        ]);
      };
      const files = [
        ...Array.from(
          { length: small },
          (_, i) => new File([table(33, i)], `Small ${i}.cube`),
        ),
        ...Array.from(
          { length: large },
          (_, i) => new File([table(side, 10_000 + i)], `Large ${i}.cube`),
        ),
      ];
      const transfer = new DataTransfer();
      for (const file of files) transfer.items.add(file);
      const target =
        document.querySelector('[data-bar="luts"]') ?? document.body;
      for (const type of ['dragenter', 'dragover', 'drop']) {
        target.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      }
    },
    { small, large, side },
  );
