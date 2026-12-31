import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';
import { expect, notBusy, settle, ui } from '../fixtures';
import { onScreen, pull, take, type XY } from '../selection/area-draw';
import { paintedOn, readThere } from '../selection/find';
import { maskOf } from '../selection/selection';

/*
 * A hand on the brushes that select (docs/build/items/S-25.md), for their
 * desktop, tablet and phone tests: a photo of things with grain and light
 * on them, whose places are known, strokes over it, and what they took.
 */

export const FRUIT: XY = [1200, 800];

type Is = (x: number, y: number) => boolean;
const round =
  (cx: number, cy: number, radius: number): Is =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) < radius;

/** Where each of them is: a plum on a pear, a lemon beside them, and one far off as the lemon is. */
export const IS = {
  pear: round(430, 420, 230),
  plum: round(500, 470, 90),
  lemon: round(900, 300, 130),
  far: round(1100, 700, 50),
} as const satisfies Record<string, Is>;
export type Fruit = keyof typeof IS;

const COLORS: [is: Is, color: readonly [number, number, number]][] = [
  [IS.plum, [110, 50, 120]],
  [IS.pear, [140, 170, 60]],
  [IS.lemon, [225, 190, 50]],
  [IS.far, [225, 190, 50]],
];
const TABLE = [150, 140, 135] as const;

/** They lie on a gray table, lit from the left, with a camera's grain on all of it. */
export function fruitPhoto(name = 'fruit.png') {
  let at = 7;
  const grain = () => {
    at = (Math.imul(at, 1103515245) + 12345) & 0x7fffffff;
    return (at / 0x7fffffff - 0.5) * 16;
  };
  const [width, height] = FRUIT;
  return {
    name,
    mimeType: 'image/png',
    buffer: pixelPng(width, height, (x, y) => {
      const [r, g, b] = COLORS.find(([is]) => is(x, y))?.[1] ?? TABLE;
      const light = 1.12 - (0.3 * x) / width;
      const noise = grain();
      const lit = (value: number) =>
        Math.max(0, Math.min(255, Math.round(value * light + noise)));
      return [lit(r), lit(g), lit(b)] as const;
    }),
  };
}

/** Takes the brush that selects what it is rubbed over, once it can spread. */
export async function takeBrush(page: Page) {
  await take(page, 'k');
  await readThere(page);
}

/** Rubs from one of the photo's pixels through others; `alt`: with ⌥ held. */
export async function rubOver(
  page: Page,
  points: readonly XY[],
  {
    alt = false,
    hold = false,
    steps = 6,
    size = FRUIT,
  }: { alt?: boolean; hold?: boolean; steps?: number; size?: XY } = {},
) {
  const at: XY[] = [];
  for (const point of points) at.push(await onScreen(page, size, point));
  if (alt) await page.keyboard.down('Alt');
  await pull(page, at, { hold, steps });
  if (alt) await page.keyboard.up('Alt');
}

/** Picks up a stroke that waits under the hand. */
export const letGo = (page: Page) => page.mouse.up();

/** The brush's size, in pixels of the photo. */
export const sizeField = (page: Page) =>
  ui(page).column.getByRole('spinbutton', {
    name: /^(Brush size|브러시 크기)$/,
  });

/** Its ring over the photo, and what is said in it. */
export const ring = (page: Page) =>
  page.locator('[data-stage] [data-edge-brush]:not([inert] *)');

/** The + and − of what a stroke does. */
export const rubs = (page: Page, which: 'add' | 'take') =>
  ui(page).editor.locator(`[data-rub="${which}"]`);

export const spreads = (page: Page) =>
  ui(page).column.locator('[data-rub-spreads]');

/** Keeps in the page which of the things' pixels are which, for `overlap`. */
async function keepPlaces(page: Page) {
  if (await page.evaluate(() => '__places' in window)) return;
  const [width, height] = FRUIT;
  const places = Object.values(IS).map((is) => {
    const bits = Buffer.alloc(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) if (is(x, y)) bits[y * width + x] = 1;
    }
    return bits;
  });
  const all = Buffer.alloc(width * height);
  places.forEach((bits, k) => {
    for (let i = 0; i < all.length; i++) all[i] |= bits[i] << k;
  });
  await page.evaluate((text) => {
    const { buffer } = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    Object.assign(window, { __places: new Uint8Array(buffer) });
  }, all.toString('base64'));
}

/**
 * How much of what is selected, and of these things less those (each but
 * for what lies on it), is in both, over what is in either.
 */
export async function overlap(
  page: Page,
  things: readonly Fruit[],
  less: readonly Fruit[] = [],
) {
  await keepPlaces(page);
  const names = Object.keys(IS) as Fruit[];
  const bits = (all: readonly Fruit[]) =>
    all.reduce((sum, name) => sum | (1 << names.indexOf(name)), 0);
  return page.evaluate(
    async ([wanted, less]) => {
      const host = window as unknown as {
        __places: Uint8Array;
        __photoE2E: { selectionMask(): Promise<{ data: Uint8Array } | null> };
      };
      const mask = await host.__photoE2E.selectionMask();
      if (!mask) return 0;
      let [both, either] = [0, 0];
      host.__places.forEach((place, p) => {
        const is = (place & wanted) !== 0 && (place & less) === 0;
        const picked = mask.data[p] >= 128;
        if (is && picked) both++;
        if (is || picked) either++;
      });
      return both / either;
    },
    [bits(things), bits(less)],
  );
}

/**
 * Keeps what the stroke under the hand shows: which of the screen's pixels
 * on the photo are painted, and where on it each is.
 */
export async function noteShown(page: Page) {
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');
  // The exact one, once the hand rests.
  await page.waitForTimeout(400);
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');
  return paintedOn(page).evaluate((box) => {
    const shown = [...box.querySelectorAll('canvas')].find(
      (canvas) => canvas.style.opacity === '1',
    );
    if (!shown) throw new Error('Nothing is painted.');
    const { width, height } = shown;
    const context = new OffscreenCanvas(width, height).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(shown, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const picture = box.getBoundingClientRect();
    const on = shown.getBoundingClientRect();
    const painted = new Uint8Array(width * height);
    let count = 0;
    for (let p = 0; p < painted.length; p++) {
      const [red, green, blue, alpha] = data.subarray(4 * p, 4 * p + 4);
      // By half or more; the white line round it is not in it.
      if (alpha < 50 || (alpha === 255 && red + green + blue === 765)) continue;
      painted[p] = 1;
      count++;
    }
    const at = (length: number, start: number, wide: number, all: number) =>
      Float64Array.from(
        { length },
        (_, i) => (start + ((i + 0.5) * wide) / length) / all,
      );
    Object.assign(window, {
      __shown: {
        painted,
        across: at(width, on.left - picture.left, on.width, picture.width),
        down: at(height, on.top - picture.top, on.height, picture.height),
      },
    });
    return count;
  });
}

/**
 * How what was shown (`noteShown`) and what is selected now differ: the
 * share of the screen's pixels on the photo where they are the same, and
 * how many of the others are farther than a pixel from where the selection
 * ends.
 */
export const shownAsTaken = (page: Page) =>
  page.evaluate(async () => {
    const host = window as unknown as {
      __shown: {
        painted: Uint8Array;
        across: Float64Array;
        down: Float64Array;
      };
      __photoE2E: {
        selectionMask(): Promise<{
          width: number;
          height: number;
          data: Uint8Array;
        } | null>;
      };
    };
    const mask = await host.__photoE2E.selectionMask();
    if (!mask) throw new Error('Nothing is selected.');
    const { painted, across, down } = host.__shown;
    const wide = across.length;
    const taken = new Int8Array(painted.length).fill(-1);
    down.forEach((y, row) => {
      if (y < 0 || y >= 1) return;
      const from = Math.floor(y * mask.height) * mask.width;
      across.forEach((x, column) => {
        if (x < 0 || x >= 1) return;
        const value = mask.data[from + Math.floor(x * mask.width)];
        taken[row * wide + column] = value >= 128 ? 1 : 0;
      });
    });
    let [same, all, inside] = [0, 0, 0];
    taken.forEach((is, p) => {
      if (is < 0) return;
      all++;
      if (is === painted[p]) {
        same++;
        return;
      }
      const round = [
        -wide - 1,
        -wide,
        -wide + 1,
        -1,
        1,
        wide - 1,
        wide,
        wide + 1,
      ];
      if (round.every((by) => (taken[p + by] ?? is) === is)) inside++;
    });
    return { same: same / all, inside };
  });

export const digestOf = async (page: Page) => (await maskOf(page))?.digest;

/** What is selected is there, and the photo rests. */
export async function rests(page: Page) {
  await notBusy(page, {}, '[data-stage][aria-busy="true"]');
  await expect(paintedOn(page)).not.toHaveAttribute('data-painted', 'there');
  await settle(page);
}
