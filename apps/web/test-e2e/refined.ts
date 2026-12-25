import type { Page } from '@playwright/test';

import { areaStage, onScreen, photoBox, type XY } from './area-draw';
import { openImage, start } from './engine/agent';
import { expect, ui } from './fixtures';
import { selectArea } from './selection';

/*
 * A hand that refines the edge of what is selected (docs/build/items/
 * S-22.md): a photo with hair to find, the tool, its values and views, and
 * what is on the screen read back against the photo and the mask.
 */

/** The size of `hairy`'s photo. */
export const HAIR: XY = [1200, 800];
/** Where its middle is, and how far out its body, and its hair, go. */
export const DISC = { x: 600, y: 420, body: 220, hair: 280 };

/**
 * A dark round thing with hair all round it, on a green ground, drawn by a
 * page that is open; `noise`, how far off its colors are, as a camera's
 * photo is, and then a JPEG.
 */
export async function hairyPhoto(
  page: Page,
  [width, height]: XY = HAIR,
  noise = 0,
) {
  const data = await page.evaluate(
    async ({ width, height, noise, x, y, body, hair }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const by = width / 1200;
      context.scale(by, by);
      const ground = context.createLinearGradient(0, 0, 1200, 800);
      ground.addColorStop(0, '#5aa050');
      ground.addColorStop(1, '#3f7a48');
      context.fillStyle = ground;
      context.fillRect(0, 0, 1200, 800);
      context.fillStyle = '#5a3320';
      context.strokeStyle = '#5a3320';
      context.beginPath();
      context.arc(x, y, body, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = 2;
      for (let k = 0; k < 240; k++) {
        const a = (k * Math.PI) / 120;
        const long = hair - 45 + ((k * 7) % 45);
        context.beginPath();
        context.moveTo(
          x + (body - 10) * Math.cos(a),
          y + (body - 10) * Math.sin(a),
        );
        context.lineTo(
          x + long * Math.cos(a + 0.05),
          y + long * Math.sin(a + 0.05),
        );
        context.stroke();
      }
      if (noise) {
        // Three evenly spread are about bell-shaped together.
        const off = Float32Array.from(
          { length: 1 << 20 },
          () =>
            (Math.random() + Math.random() + Math.random() - 1.5) * 2 * noise,
        );
        const rows = 256;
        for (let top = 0; top < height; top += rows) {
          const part = context.getImageData(0, top, width, rows);
          for (let i = 0; i < part.data.length; i += 4) {
            // Each pixel its own three of them, not the ones next to it.
            const at = Math.imul(top * width + i, 2654435761) >>> 12;
            for (let c = 0; c < 3; c++) {
              part.data[i + c] += off[(at + c * 7919) & 0xfffff];
            }
          }
          context.putImageData(part, 0, top);
        }
      }
      const blob = await canvas.convertToBlob(
        noise ? { type: 'image/jpeg', quality: 0.9 } : { type: 'image/png' },
      );
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);
    },
    { width, height, noise, ...DISC },
  );
  return {
    name: noise ? 'hair.jpg' : 'hair.png',
    mimeType: noise ? 'image/jpeg' : 'image/png',
    buffer: Buffer.from(data, 'base64'),
  };
}

/** Opens it. */
export async function hairy(page: Page, size: XY = HAIR, noise = 0) {
  await start(page);
  await openImage(page, await hairyPhoto(page, size, noise));
}

/** Selects the round thing roughly, as an agent would, `out` pixels past its body. */
export const selectDisc = (
  page: Page,
  out = 8,
  more: Record<string, unknown> = {},
) => {
  const [w, h] = HAIR;
  const r = DISC.body + out;
  return selectArea(page, {
    kind: 'ellipse',
    xy: [(DISC.x - r) / w, (DISC.y - r) / h, (2 * r) / w, (2 * r) / h],
    ...more,
  });
};

/** One of the edge's values by its name, as the number it says. */
export const edgeValue = (page: Page, name: string) =>
  ui(page).column.getByRole('spinbutton', { name, exact: true });

/** Types one, and leaves it: what is typed next is the editor's. */
export async function setEdge(page: Page, name: string, value: number) {
  const field = edgeValue(page, name);
  await field.fill(String(value));
  await field.press('Enter');
  await field.blur();
  await expect(field).toHaveValue(String(value));
}

/** Goes in to 100%: a pixel of the photo is one of the screen's. */
export async function at100(page: Page) {
  const zoom = () =>
    page
      .locator('[data-stage]')
      .first()
      .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));
  for (let i = 0; i < 10 && (await zoom()) < 0.999; i++) {
    await page.keyboard.press('ControlOrMeta+=');
    await page.waitForTimeout(250);
  }
  expect(await zoom()).toBeCloseTo(1, 3);
}

/** Its slider. */
export const edgeSlider = (page: Page, name: string) =>
  ui(page)
    .column.locator('[data-edge]')
    .filter({ has: page.getByRole('spinbutton', { name, exact: true }) })
    .getByRole('slider');

/** Takes the tool that refines what is selected. */
export async function refineIt(page: Page) {
  await ui(page)
    .column.getByRole('button', { name: 'Refine', exact: true })
    .click();
  await expect(areaStage(page)).toBeVisible();
}

export type Look = 'line' | 'cover' | 'mask' | 'white' | 'black';

export const viewOf = (page: Page) =>
  page.locator('[data-stage] [data-refined-view]:not([inert] *)');

/** Shows what is selected another way, once it is there. */
export async function lookAs(page: Page, look: Look) {
  await ui(page).column.locator(`[data-look="${look}"]`).click();
  await viewThere(page, look);
}

export async function viewThere(page: Page, look: Look) {
  if (look === 'line') return expect(viewOf(page)).toHaveCount(0);
  await expect(viewOf(page)).toHaveAttribute('data-as', look);
  await expect(viewOf(page)).toHaveAttribute('data-refined-view', 'there');
  // Said again at once when something else came with it.
  await page.waitForTimeout(100);
  await expect(viewOf(page)).toHaveAttribute('data-refined-view', 'there');
}

/** Paints a stroke through places of the photo's pixels. */
export async function paint(
  page: Page,
  size: XY,
  points: readonly XY[],
  { hold = false, steps = 10 }: { hold?: boolean; steps?: number } = {},
) {
  const [first, ...rest] = await Promise.all(
    points.map((point) => onScreen(page, size, point)),
  );
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps });
  if (!hold) await page.mouse.up();
}

/** What of the photo is on the screen clear of the dock, in whole CSS px, and a picture of it. */
export async function shot(page: Page) {
  const box = await photoBox(page);
  const dock = await ui(page).dock.boundingBox();
  const column = await ui(page).column.boundingBox();
  const bar = await ui(page).topBar.boundingBox();
  const left = Math.ceil(Math.max(box.left, 0));
  const top = Math.ceil(Math.max(box.top, (bar?.y ?? 0) + (bar?.height ?? 0)));
  // Clear of what was said, in the corner.
  const told = await page
    .locator('[data-slot="toast"]')
    .evaluateAll((all) =>
      all.map((toast) => toast.getBoundingClientRect().top - 8),
    );
  const right = Math.floor(Math.min(box.left + box.width, column?.x ?? 1e9));
  const bottom = Math.floor(
    // Clear of the dock's own edge, which is drawn on whole pixels.
    Math.min(box.top + box.height, (dock?.y ?? 1e9) - 2, ...told),
  );
  const clip = { x: left, y: top, width: right - left, height: bottom - top };
  const png = await page.screenshot({ clip });
  return { clip, box, png: png.toString('base64') };
}

type Shot = Awaited<ReturnType<typeof shot>>;

/**
 * How far a view on the screen is from the photo as it showed (`plain`, of
 * the same place) with the mask over it, by this file's own arithmetic: the
 * most, and how many pixels are over 2 levels.
 */
export function offFrom(
  page: Page,
  plain: Shot,
  view: Shot,
  as: Exclude<Look, 'line'>,
) {
  return page.evaluate(
    async ({ plain, view, as }) => {
      const mask = await (
        window as unknown as {
          __photoE2E: {
            selectionMask(): Promise<{
              width: number;
              height: number;
              data: Uint8Array;
            } | null>;
          };
        }
      ).__photoE2E.selectionMask();
      if (!mask) throw new Error('Nothing is selected.');
      const pixels = async (png: string) => {
        const bitmap = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const color = (() => {
        const shown = document.querySelector('[data-refined-view]');
        const context = new OffscreenCanvas(1, 1).getContext('2d');
        if (!shown || !context) throw new Error('no view');
        context.fillStyle = getComputedStyle(shown).color;
        context.fillRect(0, 0, 1, 1);
        return context.getImageData(0, 0, 1, 1).data;
      })();
      const [was, is] = [await pixels(plain.png), await pixels(view.png)];
      const { box } = view;
      // What was said in the corner may be gone since.
      const clip = {
        ...view.clip,
        width: Math.min(plain.clip.width, view.clip.width),
        height: Math.min(plain.clip.height, view.clip.height),
      };
      const [sx, sy] = [mask.width / box.width, mask.height / box.height];
      /** How much of the mask is under a screen's pixel: the mean of what it covers. */
      const under = (x: number, y: number) => {
        const place = (at: number, from: number, by: number, most: number) =>
          Math.min(most, Math.max(0, (at - from) * by));
        const l = place(clip.x + x, box.left, sx, mask.width);
        const r = place(clip.x + x + 1, box.left, sx, mask.width);
        const t = place(clip.y + y, box.top, sy, mask.height);
        const b = place(clip.y + y + 1, box.top, sy, mask.height);
        if (sx <= 1.0001 && sy <= 1.0001) {
          const px = Math.min(mask.width - 1, Math.floor((l + r) / 2));
          const py = Math.min(mask.height - 1, Math.floor((t + b) / 2));
          return mask.data[py * mask.width + px] / 255;
        }
        let sum = 0;
        for (let j = Math.floor(t); j < b; j++) {
          for (let i = Math.floor(l); i < r; i++) {
            sum +=
              mask.data[j * mask.width + i] *
              (Math.min(r, i + 1) - Math.max(l, i)) *
              (Math.min(b, j + 1) - Math.max(t, j));
          }
        }
        return sum / ((r - l) * (b - t)) / 255;
      };
      const shares = new Float64Array(clip.width * clip.height);
      for (let y = 0, p = 0; y < clip.height; y++) {
        for (let x = 0; x < clip.width; x++, p++) shares[p] = under(x, y);
      }
      /** Whether the line round it is there, which a cover leaves on. */
      const lined = (x: number, y: number) => {
        let [some, none] = [false, false];
        for (let j = Math.max(0, y - 3); j <= y + 3 && j < clip.height; j++) {
          for (let i = Math.max(0, x - 3); i <= x + 3 && i < clip.width; i++) {
            if (shares[j * clip.width + i] >= 0.5) some = true;
            else none = true;
          }
        }
        return some && none;
      };
      let [most, over, count] = [0, 0, 0];
      let worst: unknown = null;
      /** The box round those over it, on the shot. */
      const where = [clip.width, clip.height, 0, 0];
      for (let y = 0; y < clip.height; y++) {
        for (let x = 0; x < clip.width; x++) {
          const at = (of: typeof plain) => (y * of.clip.width + x) * 4;
          const share = shares[y * clip.width + x];
          if (as === 'cover' && lined(x, y)) continue;
          count++;
          for (let c = 0; c < 3; c++) {
            const photo = was.data[at(plain) + c];
            const want =
              as === 'mask'
                ? share * 255
                : as === 'cover'
                  ? photo + (color[c] - photo) * 0.5 * (1 - share)
                  : photo * share + (as === 'white' ? 255 : 0) * (1 - share);
            const off = Math.abs(is.data[at(view) + c] - want);
            if (off > 2) {
              over++;
              where[0] = Math.min(where[0], x);
              where[1] = Math.min(where[1], y);
              where[2] = Math.max(where[2], x);
              where[3] = Math.max(where[3], y);
            }
            if (off > most) {
              most = off;
              worst = [x, y, c, photo, is.data[at(view) + c], want, share];
            }
          }
        }
      }
      return { most: Math.round(most * 10) / 10, over, count, worst, where };
    },
    { plain, view, as },
  );
}
