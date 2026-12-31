import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { pictureFile } from '../color/histogram';
import { expect, settle, type TestFile, ui } from '../fixtures';
import { openGroup } from '../screens/column';

/*
 * The photo compared with how it was (docs/build/items/S-18.md) for its
 * tests in any window: what stands on the stage in its place while
 * something is held, and the two together.
 */

export const stageOf = (page: Page) =>
  ui(page).editor.locator('[data-stage]:not([inert] *)');

/** What is held in the photo's place, once it is drawn and seen. */
export const lookOn = (page: Page) =>
  stageOf(page).locator('[data-look][data-shown]');

/** The canvas of the photo as it is now: under a look, the same. */
export const nowOn = (page: Page) =>
  stageOf(page).locator('[data-stage-now] [data-image] canvas').last();

/** The one before of two, once it is drawn. */
export const beforeOn = (page: Page) =>
  stageOf(page).locator('[data-before] canvas').last();

/** What is said over the photo while something is held. */
export const saidOf = (page: Page) =>
  ui(page).editor.locator('[data-look-said]');

export const compareButton = (page: Page) =>
  ui(page).topBar.getByRole('button', { name: /^(Compare|비교)$/ });

export const compareBar = (page: Page) =>
  ui(page).editor.locator('[data-compare-bar]');

export const lineOf = (page: Page) =>
  stageOf(page).getByRole('slider', { name: /^(Compare position|비교 위치)$/ });

/** Every pixel of a canvas, as one text, and its size. */
export async function bytesOf(canvas: Locator): Promise<string> {
  const { width, height, base64 } = await canvas.evaluate(
    (from: HTMLCanvasElement) => {
      const { width, height } = from;
      const copy = new OffscreenCanvas(width, height);
      const context = copy.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(from, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      let text = '';
      for (let i = 0; i < data.length; i += 0x8000) {
        text += String.fromCharCode(...data.subarray(i, i + 0x8000));
      }
      return { width, height, base64: btoa(text) };
    },
  );
  const hash = createHash('sha256').update(base64).digest('hex');
  return `${width} x ${height} ${hash}`;
}

/** The colors at places (0–1) of a canvas. */
export const colorsIn = (
  canvas: Locator,
  places: readonly (readonly [number, number])[],
) =>
  canvas.evaluate((from: HTMLCanvasElement, places) => {
    const copy = new OffscreenCanvas(from.width, from.height);
    const context = copy.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(from, 0, 0);
    return places.map(([x, y]) => [
      ...context.getImageData(
        Math.min(from.width - 1, Math.floor(from.width * x)),
        Math.min(from.height - 1, Math.floor(from.height * y)),
        1,
        1,
      ).data,
    ]);
  }, places);

/** Every color there is, softly: any value set on it shows. */
export const fields = (
  page: Page,
  size = { width: 600, height: 400 },
): Promise<TestFile> =>
  pictureFile(page, 'fields.png', 'image/png', size, (x, y) => [
    ((x % 600) * 255) / 600 + 0.5,
    ((y % 400) * 255) / 400 + 0.5,
    128 + 100 * Math.sin(x / 9) * Math.cos(y / 7),
    255,
  ]);

/** Holds something down as a mouse does, for as long as `during` takes. */
export async function whileHeld<T>(
  page: Page,
  name: Locator,
  during: () => Promise<T>,
): Promise<T> {
  await name.scrollIntoViewIfNeeded();
  const box = await name.boundingBox();
  if (!box) throw new Error('nothing to hold');
  await page.mouse.move(
    box.x + Math.min(12, box.width / 2),
    box.y + box.height / 2,
  );
  await page.mouse.down();
  try {
    return await during();
  } finally {
    await page.mouse.up();
  }
}

/** The name of a value in a group of the photo's panel, by what its number is called. */
export async function nameIn(page: Page, group: string, name: string) {
  const region = await openGroup(page, group);
  const id = await region
    .getByRole('spinbutton', { name, exact: true })
    .getAttribute('id');
  return region.locator(`label[for="${id}"]`);
}

/** Holds the key of the photo as it was, off any field it could be typed in. */
export async function holdBefore(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.down('Backslash');
  await expect(lookOn(page)).toHaveAttribute('data-look', 'before', {
    timeout: 20_000,
  });
}

/** Watches every frame from now on: the stage's boxes, and whether what is seen of the photo is ever blank. */
export async function watchFrames(page: Page) {
  await settle(page);
  await page.evaluate(() => {
    const probe = new OffscreenCanvas(8, 8).getContext('2d', {
      willReadFrequently: true,
    });
    const seen = {
      boxes: new Set<string>(),
      columns: new Set<string>(),
      blank: 0,
      frames: 0,
      looks: 0,
      /** What stood on the stage, in order: the photo, a look, the two. */
      states: [] as string[],
      stop: false,
    };
    Object.assign(window, { __frames: seen });
    const boxOf = (element: Element | null) => {
      const box = element?.getBoundingClientRect();
      return box
        ? [box.x, box.y, box.width, box.height].map(Math.round).join()
        : 'none';
    };
    const full = (canvas: HTMLCanvasElement | null | undefined) => {
      if (!canvas || !probe || !canvas.width) return false;
      probe.clearRect(0, 0, 8, 8);
      probe.drawImage(canvas, 0, 0, 8, 8);
      return probe.getImageData(4, 4, 1, 1).data[3] === 255;
    };
    const look = () => {
      if (seen.stop) return;
      const stage = document.querySelector('[data-stage]:not([inert] *)');
      const box = stage?.querySelector('[data-stage-now]') ?? null;
      seen.frames += 1;
      seen.boxes.add(boxOf(box));
      seen.columns.add(boxOf(document.querySelector('[data-column]')));
      const shown = stage?.querySelector('[data-look][data-shown]');
      const before = stage?.querySelector('[data-before]');
      const now = box?.querySelector<HTMLElement>(
        '[data-image] canvas, [data-image] img',
      );
      const state = shown ? 'look' : before ? 'two' : 'photo';
      if (seen.states.at(-1) !== state) seen.states.push(state);
      const last = [...(shown?.querySelectorAll('canvas') ?? [])].at(-1);
      if (shown) seen.looks += 1;
      const seenOne = shown ? last : now;
      if (
        seenOne instanceof HTMLImageElement
          ? !seenOne.complete
          : !full(seenOne as HTMLCanvasElement | undefined)
      ) {
        seen.blank += 1;
      }
      requestAnimationFrame(look);
    };
    look();
  });
}

export type Frames = {
  boxes: string[];
  columns: string[];
  blank: number;
  frames: number;
  looks: number;
  states: string[];
};

/** What the frames since showed. */
export const framesSeen = (page: Page): Promise<Frames> =>
  page.evaluate(async () => {
    const seen = (
      window as unknown as {
        __frames: {
          boxes: Set<string>;
          columns: Set<string>;
          blank: number;
          frames: number;
          looks: number;
          states: string[];
          stop: boolean;
        };
      }
    ).__frames;
    for (let i = 0; i < 3; i++) {
      await new Promise((next) => requestAnimationFrame(next));
    }
    seen.stop = true;
    const { boxes, columns, ...rest } = seen;
    return { ...rest, boxes: [...boxes], columns: [...columns] };
  });

/** The photo is drawn as it is now. */
export async function drawnNow(page: Page) {
  await expect(stageOf(page)).toHaveAttribute('aria-busy', 'false', {
    timeout: 45_000,
  });
  // The picture before is under it until it is on its canvas.
  await expect(
    stageOf(page).locator('[data-stage-now] canvas[aria-hidden="true"]'),
  ).toHaveCount(0);
  await settle(page);
}

/** Asks of this kind reach the render worker this much later, and are counted. */
export const slowed = (page: Page, type: 'look' | 'bake', ms: number) =>
  page.addInitScript(
    ({ type, ms }) => {
      const asked = { count: 0 };
      Object.assign(window, { __asked: asked });
      const { postMessage } = Worker.prototype;
      Worker.prototype.postMessage = function (
        this: Worker,
        ...given: unknown[]
      ) {
        const [message] = given as [{ type?: string } | undefined];
        if (message?.type !== type) {
          Reflect.apply(postMessage, this, given);
          return;
        }
        asked.count += 1;
        setTimeout(() => Reflect.apply(postMessage, this, given), ms);
      };
    },
    { type, ms },
  );

export const askedFor = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __asked: { count: number } }).__asked.count,
  );
