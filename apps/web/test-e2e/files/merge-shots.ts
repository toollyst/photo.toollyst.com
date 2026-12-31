import type { Page } from '@playwright/test';

import { expect } from '../fixtures';
import { importFiles, libraryOf } from '../home/library';

/*
 * Shots of one drawn scene, as a camera would take them: a part of it, at
 * an exposure, with someone passing by, sharp here or there. Drawn in the
 * page, imported as the person's files, never opened.
 */

export type Shot = {
  name: string;
  /** Where in the scene (1600 × 700) it looks, and how much of it. */
  x?: number;
  width?: number;
  height?: number;
  /** Its light, in stops from the scene's own. */
  stops?: number;
  /** A red passer-by, that far into the shot (0–1). */
  passer?: number;
  /** Sharp left of its middle, or right of it; left out: all over. */
  sharp?: 'left' | 'right';
  /** Another place altogether. */
  elsewhere?: boolean;
};

export async function drawShots(
  page: Page,
  shots: readonly Shot[],
): Promise<{ name: string; bytes: Buffer }[]> {
  const drawn = await page.evaluate(async (shots) => {
    const scene = (seed: number) => {
      const canvas = new OffscreenCanvas(1600, 700);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      const light = context.createLinearGradient(0, 0, 0, 700);
      light.addColorStop(0, '#7690b0');
      light.addColorStop(1, '#605848');
      context.fillStyle = light;
      context.fillRect(0, 0, 1600, 700);
      let v = seed;
      const next = () => {
        v = (v * 16807) % 2147483647;
        return v / 2147483647;
      };
      for (let i = 0; i < 900; i++) {
        const level = 50 + next() * 130;
        context.fillStyle = `rgb(${level} ${level * (0.7 + next() * 0.5)} ${level * (0.7 + next() * 0.5)})`;
        const side = 6 + next() * 34;
        const x = next() * 1600;
        const y = next() * 700;
        if (i % 3) context.fillRect(x, y, side, side * (0.4 + next()));
        else {
          context.beginPath();
          context.arc(x, y, side / 2, 0, Math.PI * 2);
          context.fill();
        }
      }
      return canvas;
    };
    const here = scene(7);
    const there = scene(9091);
    const out: string[] = [];
    for (const shot of shots) {
      const { x = 400, width = 720, height = 480, stops = 0 } = shot;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      const from = shot.elsewhere ? there : here;
      context.drawImage(from, -x, -110);
      if (shot.sharp) {
        const soft = new OffscreenCanvas(width, height);
        const blurred = soft.getContext(
          '2d',
        ) as OffscreenCanvasRenderingContext2D;
        blurred.filter = 'blur(5px)';
        blurred.drawImage(from, -x, -110);
        const half = width / 2;
        const at = shot.sharp === 'left' ? half : 0;
        context.drawImage(soft, at, 0, half, height, at, 0, half, height);
      }
      if (shot.passer !== undefined) {
        context.fillStyle = '#e01818';
        context.fillRect(shot.passer * width, height * 0.35, 50, 150);
      }
      if (stops) {
        // As light adds up, then as a screen shows it.
        const image = context.getImageData(0, 0, width, height);
        const gain = 2 ** (stops / 2.2);
        for (let i = 0; i < image.data.length; i++) {
          if (i % 4 < 3) image.data[i] = Math.min(255, image.data[i] * gain);
        }
        context.putImageData(image, 0, 0);
      }
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      out.push(btoa(text));
    }
    return out;
  }, shots);
  return drawn.map((base64, i) => ({
    name: shots[i].name,
    bytes: Buffer.from(base64, 'base64'),
  }));
}

/** Draws the shots and brings them in, none opened. */
export async function importShots(page: Page, shots: readonly Shot[]) {
  const files = await drawShots(page, shots);
  await importFiles(page, files);
  return files;
}

/** The merge dialog as it is open. */
export const mergeOf = (page: Page) => {
  const dialog = page.locator('[data-slot="dialog-content"][data-open]');
  const stage = dialog.locator('[data-pages-stage]');
  return {
    dialog,
    stage,
    view: dialog.locator('[data-merge-view]'),
    picture: '[data-merge-view] [data-pages-stage] canvas',
    shots: dialog.locator('[data-shot]'),
    shot: (name: string) =>
      dialog
        .getByRole('list', { name: 'Photos to merge' })
        .getByRole('button', { name }),
    kind: (name: string) =>
      dialog
        .getByRole('group', { name: 'How they are merged' })
        .getByRole('button', { name, exact: true }),
    ready: () =>
      expect(stage).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 }),
    choose: async (what: string, option: string) => {
      await dialog.getByRole('combobox', { name: what, exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    },
    merge: () =>
      dialog.getByRole('button', { name: 'Merge', exact: true }).click(),
  };
};

/** Every photo of Home picked, and the merge dialog open for them. */
export async function askedToMerge(page: Page) {
  await libraryOf(page).cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Shift+ControlOrMeta+m');
  const merge = mergeOf(page);
  await expect(merge.dialog).toBeVisible();
  return merge;
}

/** The toast a merge that is done says so with. */
export const mergedToast = (page: Page) =>
  page.locator('[data-slot="toast"]').filter({ hasText: 'Merged into' });
