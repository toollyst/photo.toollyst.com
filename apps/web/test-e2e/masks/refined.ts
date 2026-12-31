import type { Page } from '@playwright/test';
import { call, openImage, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { areaStage, onScreen, type XY } from '../selection/area-draw';
import {
  useSelection as changeSelection,
  edgeOf,
  edgeThere,
  selectArea,
} from '../selection/selection';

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

/** Goes in or out to 100%: a pixel of the photo is one of the screen's. */
export async function at100(page: Page) {
  const zoom = () =>
    page
      .locator('[data-stage]')
      .first()
      .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));
  for (let i = 0; i < 10; i++) {
    const now = await zoom();
    if (Math.abs(now - 1) < 0.001) break;
    await page.keyboard.press(now < 1 ? 'ControlOrMeta+=' : 'ControlOrMeta+-');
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

/**
 * Where the photo is on the screen, in the screen's own pixels: along each
 * side what the stage shows of it (`from`, `to`), and where all of it would
 * begin (`start`) and how long it is. It is laid out between pixels and put
 * on whole ones: the screen's, or, where a test has a page play a screen of
 * more pixels, whole CSS px.
 */
const putAt = (page: Page) =>
  ui(page).stage.evaluate((photo) => {
    const stage = photo.closest('[data-stage]')?.getBoundingClientRect();
    if (!stage) throw new Error('no stage');
    const box = photo.getBoundingClientRect();
    const ratio = window.devicePixelRatio;
    // A length under the least a page is laid out by, but not in its pixels.
    const probe = document.createElement('div');
    probe.style.cssText = `position: fixed; width: ${1.01 / 64 / ratio}px`;
    document.body.append(probe);
    const own = ratio === 1 || probe.getBoundingClientRect().width > 0;
    probe.remove();
    const whole = own ? ratio : 1;
    const along = (start: number, end: number, room: [number, number]) => {
      const [a, b] = [Math.max(start, room[0]), Math.min(end, room[1])];
      const [from, to] = [a, b].map(
        (at) => (Math.round(at * whole) / whole) * ratio,
      );
      const scale = (to - from) / (b - a);
      return {
        from,
        to,
        start: from - (a - start) * scale,
        long: (end - start) * scale,
      };
    };
    return {
      ratio,
      across: along(box.left, box.right, [stage.left, stage.right]),
      down: along(box.top, box.bottom, [stage.top, stage.bottom]),
    };
  });

/** What of the photo is on the screen clear of the dock, out to the last pixel that is all its own, in the screen's pixels, and a picture of it. */
export async function shot(page: Page) {
  const { ratio, across, down } = await putAt(page);
  const dock = await ui(page).dock.boundingBox();
  // A phone has none.
  const column =
    (await ui(page).column.count()) && (await ui(page).column.boundingBox());
  const bar = await ui(page).topBar.boundingBox();
  const left = Math.ceil(Math.max(across.from, 0));
  const top = Math.ceil(
    Math.max(down.from, ((bar?.y ?? 0) + (bar?.height ?? 0)) * ratio),
  );
  // Clear of what was said, in the corner.
  const told = await page
    .locator('[data-slot="toast"]')
    .evaluateAll((all) =>
      all.map((toast) => toast.getBoundingClientRect().top - 8),
    );
  // Beside the photo, or under it as an upright tablet has them.
  const beside = column && column.x > 0 ? column.x : 1e9;
  const under = column && !column.x ? column.y : 1e9;
  const right = Math.floor(Math.min(across.to, beside * ratio));
  const bottom = Math.floor(
    Math.min(
      down.to,
      // Clear of the dock's own edge, which is drawn on whole pixels.
      ...[(dock?.y ?? 1e9) - 2, under, ...told].map((y) => y * ratio),
    ),
  );
  const clip = { x: left, y: top, width: right - left, height: bottom - top };
  const all = (await page.screenshot()).toString('base64');
  const png = await page.evaluate(
    async ({ all, clip: { x, y, width, height } }) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${all}`)).blob(),
      );
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext('2d')?.drawImage(bitmap, -x, -y);
      const bytes = new Uint8Array(
        await (await canvas.convertToBlob()).arrayBuffer(),
      );
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);
    },
    { all, clip },
  );
  return { clip, across, down, ratio, png };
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
      const { across, down, ratio } = view;
      // What was said in the corner may be gone since.
      const clip = {
        ...view.clip,
        width: Math.min(plain.clip.width, view.clip.width),
        height: Math.min(plain.clip.height, view.clip.height),
      };
      /** What of the mask is under each pixel of the screen, from one on: right between two of its own, either is. */
      const under = (
        { start, long }: typeof across,
        first: number,
        count: number,
        most: number,
      ) =>
        Array.from({ length: count }, (_, i) => {
          const by = most / long;
          const from = Math.max(0, (first + i - start) * by);
          const to = Math.min(most, (first + i + 1 - start) * by);
          if (by > 1.0001) return [[from, to]];
          const middle = (from + to) / 2;
          return [...new Set([middle - 1e-6, middle + 1e-6].map(Math.floor))]
            .filter((own) => own >= 0 && own < most)
            .map((own) => [own, own + 1]);
        });
      const columns = under(across, clip.x, clip.width, mask.width);
      const rows = under(down, clip.y, clip.height, mask.height);
      /** How much of the mask is there: the mean of what it covers. */
      const mean = ([t, b]: number[], [l, r]: number[]) => {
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
        for (let x = 0; x < clip.width; x++, p++) {
          shares[p] = mean(rows[y][0], columns[x][0]);
        }
      }
      /** Whether the line round it is there, which a cover leaves on. */
      const near = Math.ceil(3 * ratio);
      const lined = (x: number, y: number) => {
        let [some, none] = [false, false];
        const [y1, x1] = [y + near, x + near];
        for (let j = Math.max(0, y - near); j <= y1 && j < clip.height; j++) {
          for (let i = Math.max(0, x - near); i <= x1 && i < clip.width; i++) {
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
          if (as === 'cover' && lined(x, y)) continue;
          count++;
          const one = rows[y].length * columns[x].length === 1;
          const either = one
            ? [shares[y * clip.width + x]]
            : rows[y].flatMap((row) =>
                columns[x].map((column) => mean(row, column)),
              );
          for (let c = 0; c < 3; c++) {
            const photo = was.data[at(plain) + c];
            const now = is.data[at(view) + c];
            const want = (share: number) =>
              as === 'mask'
                ? share * 255
                : as === 'cover'
                  ? photo + (color[c] - photo) * 0.5 * (1 - share)
                  : photo * share + (as === 'white' ? 255 : 0) * (1 - share);
            const off = Math.min(
              ...either.map((share) => Math.abs(now - want(share))),
            );
            if (off > 2) {
              over++;
              where[0] = Math.min(where[0], x);
              where[1] = Math.min(where[1], y);
              where[2] = Math.max(where[2], x);
              where[3] = Math.max(where[3], y);
            }
            if (off > most) {
              most = off;
              worst = [x, y, c, photo, now, either.map(want), either];
            }
          }
        }
      }
      return { most: Math.round(most * 10) / 10, over, count, worst, where };
    },
    { plain, view, as },
  );
}

/** The photo as it is on the screen, no line round anything; what was selected is again after. */
export async function photoAlone(page: Page) {
  await changeSelection(page, { action: 'deselect' });
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');
  const plain = await shot(page);
  await call(page, 'undo', { photoId: null, redo: false });
  return plain;
}

/**
 * Every view is the photo (`plain`) with the mask over it, to two levels,
 * out to the last of the photo's pixels on each side: `lookAt` shows one.
 */
export async function expectViewsTrue(
  page: Page,
  plain: Shot,
  lookAt: (look: Exclude<Look, 'line'>) => Promise<void>,
  what: string,
) {
  for (const as of ['cover', 'mask', 'white', 'black'] as const) {
    await lookAt(as);
    // The line round it, on that one alone, is drawn by itself.
    if (as === 'cover') await edgeThere(page);
    await page.mouse.move(2, 2);
    const off = await offFrom(page, plain, await shot(page), as);
    expect(off, `${as}, ${what}: ${JSON.stringify(off)}`).toMatchObject({
      over: 0,
    });
  }
}

/** The test of that by the column, on whatever screen the file or its group has. */
export function viewsShowTrue() {
  test('show the photo with the mask over it, to two levels and to its edges, fitted, smaller and at 100%', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await hairy(page);
    await selectDisc(page);
    await changeSelection(page, { action: 'feather', amount: 1 });
    await edgeThere(page);
    await refineIt(page);
    const look = (as: Look) => lookAs(page, as);
    const seen = async (what: string) =>
      expectViewsTrue(page, await photoAlone(page), look, what);
    await seen('fitted');
    await page.keyboard.press('ControlOrMeta+-');
    await page.waitForTimeout(250);
    await seen('smaller');
    await at100(page);
    await seen('at 100%');
  });
}

/** Lets a test hold what the window asks its workers, by its type, until it is let go. */
const holdable = (page: Page) =>
  page.addInitScript(() => {
    const own = window as unknown as { __hold(types: string[]): void };
    const post = Worker.prototype.postMessage as (...all: unknown[]) => void;
    let types: string[] = [];
    let held: { type: string; ask: () => void }[] = [];
    Worker.prototype.postMessage = function (...all: unknown[]) {
      const { type = '' } = (all[0] ?? {}) as { type?: string };
      const ask = () => post.apply(this, all);
      if (types.includes(type)) held.push({ type, ask });
      else ask();
    };
    own.__hold = (now) => {
      types = now;
      const all = held;
      held = all.filter(({ type }) => types.includes(type));
      for (const { type, ask } of all) if (!types.includes(type)) ask();
    };
  });
/** A view to be painted, and the whole mask of what an outline selects. */
const [VIEW, WHOLE] = ['edge-paint', 'outline'];
/** Holds these from now on, and lets go of any others. */
const hold = (page: Page, types: string[]) =>
  page.evaluate(
    (types) =>
      (window as unknown as { __hold(types: string[]): void }).__hold(types),
    types,
  );

/** The columns and rows of a place on the screen that differ over 2 levels along more than half of it, and by how much there; told from every fifth of its pixels. */
const linesApart = (page: Page, one: Shot, other: Shot) =>
  page.evaluate(
    async (pngs) => {
      const [one, other] = await Promise.all(
        pngs.map(async (png) => {
          const bitmap = await createImageBitmap(
            await (await fetch(`data:image/png;base64,${png}`)).blob(),
          );
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no canvas');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height);
        }),
      );
      // What was said in the corner may be gone since.
      const width = Math.min(one.width, other.width);
      const height = Math.min(one.height, other.height);
      const off = (x: number, y: number) => {
        const [a, b] = [one, other].map((of) => (y * of.width + x) * 4);
        return Math.max(
          ...[0, 1, 2].map((c) =>
            Math.abs(one.data[a + c] - other.data[b + c]),
          ),
        );
      };
      const middle = (all: number[]) =>
        all.sort((a, b) => a - b)[all.length >> 1];
      const of = (count: number, long: number, at: typeof off) =>
        Array.from({ length: count }, (_, i) =>
          middle(
            Array.from({ length: Math.floor(long / 5) }, (_, j) =>
              at(i, 5 * j),
            ),
          ),
        ).flatMap((most, i) => (most > 2 ? [[i, most]] : []));
      return {
        columns: of(width, height, off),
        rows: of(height, width, (y, x) => off(x, y)),
      };
    },
    [one.png, other.png],
  );

/**
 * A photo larger than the stage pushed about under each view, looked at
 * before anything is drawn for where it is: what is newly on the stage and
 * what was there are covered as they are once that is, with no line
 * between the two, bare or covered twice. The first of them is so before
 * the whole mask is there too.
 */
export function viewsPushedTrue() {
  test('pushed on a photo larger than the stage, they cover it with no line where what is newly seen begins', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await holdable(page);
    await hairy(page, [2400, 1600]);
    // Soft all over what is looked at: every view lets the photo through.
    await selectDisc(page);
    await changeSelection(page, { action: 'feather', amount: 20 });
    await edgeThere(page);
    await refineIt(page);
    await page.mouse.move(...(await onScreen(page, HAIR, [420, 260])));
    await page.keyboard.down('ControlOrMeta');
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -41);
    await page.keyboard.up('ControlOrMeta');

    const pushed = async (as: Exclude<Look, 'line'>, held: string[]) => {
      // Newly seen on its left and top, then on its right and bottom.
      for (const [x, y] of [
        [-61.3, -47.7],
        [33.1, 90.3],
      ]) {
        await hold(page, [...held, VIEW]);
        await page.mouse.move(400, 300);
        await page.mouse.wheel(x, y);
        await page.evaluate(
          () =>
            new Promise((drawn) =>
              requestAnimationFrame(() => requestAnimationFrame(drawn)),
            ),
        );
        const before = await shot(page);
        const bare = await viewOf(page).evaluate((view) => {
          const stage = view.closest('[data-stage]')?.getBoundingClientRect();
          const front = [...view.querySelectorAll('canvas')]
            .slice(1)
            .find((canvas) => canvas.style.opacity === '1')
            ?.getBoundingClientRect();
          if (!stage || !front) throw new Error('no view');
          return Math.max(
            front.left - stage.left,
            front.top - stage.top,
            stage.right - front.right,
            stage.bottom - front.bottom,
          );
        });
        // Still the one drawn before the push.
        expect(bare).toBeGreaterThan(8);
        await hold(page, held);
        await viewThere(page, as);
        const apart = await linesApart(page, before, await shot(page));
        expect(apart, `${as}, pushed ${x} and ${y}, without ${held}`).toEqual({
          columns: [],
          rows: [],
        });
      }
    };

    await hold(page, [WHOLE]);
    await lookAs(page, 'cover');
    await expect(viewOf(page)).toHaveAttribute('data-live', '');
    await pushed('cover', [WHOLE]);
    await hold(page, []);
    for (const as of ['cover', 'mask', 'white', 'black'] as const) {
      await lookAs(page, as);
      await expect(viewOf(page)).not.toHaveAttribute('data-live');
      await viewThere(page, as);
      await pushed(as, []);
    }
  });
}
