import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, test, ui } from '../fixtures';
import { setEdge } from '../masks/refined';
import { pill } from '../photo/detail';
import { largeScene } from '../screens/add-sheet';
import { take, type XY } from '../selection/area-draw';
import {
  doWork,
  idle,
  selectionAgain,
  toolsNow,
  type WorkId,
  work,
} from '../selection/area-work';
import { finder, openThings } from '../selection/find';
import { edgeThere, selectArea } from '../selection/selection';
import { THINGS } from '../things';

/*
 * What is done with a selection on a photo of 24 MP (docs/build/items/S-23.md):
 * from the press until the edit is in, until the first picture with it, and
 * until all its pixels are there; what the window does meanwhile; how close a
 * correction behind the selection follows the hand; and what filling from
 * around takes. The models are stand-ins that answer at once, so the time is
 * the app's own. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/area-work --project=bench
 */

const SCALE = 10;
const SIZE: XY = [600 * SCALE, 400 * SCALE];
const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];

test.beforeEach(() => test.setTimeout(600_000));

type Took = {
  /** The edit is in: said, or on the list of the layers. */
  landed: number;
  /** The first picture with it is on the stage. */
  first: number | null;
  /** All of its pixels are there. */
  full: number;
  /** What is being done was said. */
  told: number | null;
  /** The longest the window was held, in ms. */
  held: number;
};

/** Notes, frame by frame from the next press on, what the page shows. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const small = new OffscreenCanvas(48, 32).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const picture = () => {
      const stage = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (!stage?.width) return '';
      small.clearRect(0, 0, 48, 32);
      small.drawImage(stage, 0, 0, 48, 32);
      return small.getImageData(0, 0, 48, 32).data.join();
    };
    const doing = () =>
      `${document.querySelectorAll('[data-column] nav li').length}|${document.querySelector('[data-area-work-said]')?.textContent}|${document.querySelector('[data-column] h2')?.textContent}`;
    const busy = () => !!document.querySelector('[aria-busy="true"]');
    const seen = {
      from: 0,
      landed: 0,
      first: 0,
      last: 0,
      told: 0,
      held: 0,
      quiet: 0,
    };
    Object.assign(window, { __seen: seen });
    const tasks = new PerformanceObserver((list) => {
      for (const { startTime, duration } of list.getEntries()) {
        if (seen.from && startTime + duration > seen.from) {
          seen.held = Math.max(seen.held, duration);
        }
      }
    });
    tasks.observe({ type: 'longtask' });
    const [was, did] = [picture(), doing()];
    let now = was;
    const start = () => {
      seen.from = performance.now();
      const look = () => {
        const at = performance.now() - seen.from;
        if (!seen.landed && doing() !== did) seen.landed = at;
        if (!seen.told && document.querySelector('[data-slot="toast"]')) {
          seen.told = at;
        }
        const next = picture();
        if (next !== now) {
          if (!seen.first) seen.first = at;
          seen.last = at;
          now = next;
        }
        // Idle for ten frames, once it is in: all of it was drawn then.
        if (busy() || !seen.landed) seen.quiet = 0;
        else if (!seen.quiet) seen.quiet = at;
        if (seen.quiet && at - seen.quiet > 400) tasks.disconnect();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    window.addEventListener('pointerdown', start, {
      capture: true,
      once: true,
    });
  });

const noted = async (page: Page): Promise<Took> => {
  await page.waitForFunction(
    () => {
      const { __seen: seen } = window as unknown as {
        __seen: { from: number; quiet: number };
      };
      return seen.quiet > 0 && performance.now() - seen.from - seen.quiet > 450;
    },
    null,
    { timeout: 300_000 },
  );
  return page.evaluate(() => {
    const { landed, first, last, told, held, quiet } = (
      window as unknown as { __seen: Record<string, number> }
    ).__seen;
    return {
      landed: Math.round(landed),
      first: first ? Math.round(first) : null,
      full: Math.round(Math.max(last, quiet)),
      told: told ? Math.round(told) : null,
      held: Math.round(held),
    };
  });
};

const [cx, cy] = THINGS.ball.at;
const SELECTIONS: Record<string, (page: Page) => Promise<unknown>> = {
  'a soft lasso': async (page) => {
    await selectArea(page, {
      kind: 'lasso',
      xy: [
        cx - 90,
        cy - 80,
        cx + 60,
        cy - 95,
        cx + 95,
        cy + 40,
        cx - 20,
        cy + 95,
      ].map((value, i) => value / (i % 2 ? 400 : 600)),
    });
    await setEdge(page, 'Soften edge', 20);
  },
  'the subject': (page) => finder(page, 'subject').click(),
  'a thing': (page) =>
    selectArea(page, {
      kind: 'object',
      xy: [cx / 600, cy / 400],
      take: 'whole',
    }),
  'a color': (page) =>
    selectArea(page, {
      kind: 'color',
      xy: [cx / 600, cy / 400],
      tolerance: 24,
      contiguous: false,
    }),
  'the subject, its edge found again': async (page) => {
    await finder(page, 'subject').click();
    await edgeThere(page);
    await call(page, 'selection', {
      photoId: null,
      action: 'refine',
      amount: 0.5,
    });
  },
};

const undone = async (page: Page, steps: number) => {
  while ((await toolsNow(page)).length > steps) {
    await page.keyboard.press('ControlOrMeta+z');
    await idle(page, 120_000);
  }
};

/** Everything a press does, on each kind of selection. */
for (const [name, select] of Object.entries(SELECTIONS)) {
  test(`on ${name}`, async ({ page }) => {
    await openThings(page, { items: ALL, scale: SCALE });
    await idle(page, 120_000);
    // What a mask goes on: darker all over.
    const { stepId } = (await addLayer(page, 'layer:adjust', {
      exposure: -1,
    })) as { stepId: string };
    await idle(page, 120_000);
    const before = (await toolsNow(page)).length;
    const press: Record<string, () => Promise<unknown>> = {
      fill: async () => {
        await doWork(page, 'fill');
        await page.locator('[data-fill-way="color"]').click();
        await watch(page);
        await page.getByRole('button', { name: 'Apply' }).click();
      },
      stroke: async () => {
        await doWork(page, 'stroke');
        await watch(page);
        await page.getByRole('button', { name: 'Apply' }).click();
      },
    };
    const plain = async (id: WorkId) => {
      await watch(page);
      await doWork(page, id);
    };
    for (const id of [
      'erase',
      'fill',
      'adjust',
      'mask',
      'background',
      'layer',
      'stroke',
      'crop',
    ] as const) {
      const times: Took[] = [];
      for (let round = 0; round < 3; round++) {
        if (id === 'mask') {
          await call(page, 'select', { photoId: null, id: stepId, same: null });
        } else {
          await call(page, 'select', {
            photoId: null,
            id: 'source',
            same: null,
          });
        }
        await take(page, 'm');
        await select(page);
        await edgeThere(page);
        await page.keyboard.press('Escape');
        await expect(work(page)).toHaveAttribute('data-area-work', 'all');
        await idle(page, 120_000);
        await (press[id] ?? (() => plain(id)))();
        times.push(await noted(page));
        if (id === 'mask') {
          await page.keyboard.press('ControlOrMeta+z');
          await idle(page, 120_000);
        } else await undone(page, before);
        await page.keyboard.press('ControlOrMeta+d');
      }
      const all = (key: keyof Took) =>
        times.map((each) => each[key] ?? '-').join(' ');
      console.log(
        `S-23 ${name}, ${id}: in ${all('landed')}, first picture ${all('first')}, all of it ${all('full')}, said ${all('told')}, window held ${all('held')} ms`,
      );
    }
  });
}

/** Drags a value, 60 moves of 16 ms, and how far apart the pictures come, in ms. */
async function dragged(page: Page) {
  const thumb = ui(page)
    .column.getByRole('group', { name: 'Exposure', exact: true })
    .locator('[data-slot="slider-thumb"]');
  const box = await thumb.boundingBox();
  if (!box) throw new Error('no exposure');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.evaluate(() => {
    const small = new OffscreenCanvas(48, 32).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const host = window as unknown as { __at: number[]; __stop: boolean };
    host.__at = [];
    host.__stop = false;
    let last = '';
    const look = () => {
      const stage = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (stage?.width) {
        small.drawImage(stage, 0, 0, 48, 32);
        const now = small.getImageData(0, 0, 48, 32).data.join();
        if (now !== last) host.__at.push(performance.now());
        last = now;
      }
      if (!host.__stop) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (let i = 1; i <= 90; i++) {
    await page.mouse.move(x - i * 0.6, y);
    await page.waitForTimeout(16);
  }
  const at = await page.evaluate(() => {
    const host = window as unknown as { __at: number[]; __stop: boolean };
    host.__stop = true;
    return host.__at;
  });
  await page.mouse.up();
  await idle(page, 120_000);
  await page.keyboard.press('ControlOrMeta+z');
  await idle(page, 120_000);
  return at
    .slice(1)
    .map((time, i) => time - at[i])
    .sort((a, b) => a - b);
}

test('a correction dragged behind a soft lasso, as it is or drawn once, and behind none', async ({
  page,
}) => {
  await openThings(page, { items: ALL, scale: SCALE });
  await idle(page, 120_000);
  await SELECTIONS['a soft lasso'](page);
  await edgeThere(page);
  // The three layers, one shown at a time: the area itself, the same baked, none.
  const make = async (kind: 'live' | 'baked' | 'none') => {
    if (kind === 'none') {
      return (
        (await addLayer(page, 'layer:adjust', {
          exposure: -0.1,
        })) as { stepId: string }
      ).stepId;
    }
    if (kind === 'live') {
      const made = (await call(page, 'selection', {
        photoId: null,
        action: 'adjust',
        on: 'photo',
      })) as { stepId: string };
      return made.stepId;
    }
    // With all there is of the picture, it looks at the picture: drawn once.
    await selectArea(page, {
      kind: 'color',
      xy: [0.5, 0.5],
      tolerance: 255,
      contiguous: false,
      how: 'intersect',
    });
    await edgeThere(page);
    const made = (await call(page, 'selection', {
      photoId: null,
      action: 'adjust',
      on: 'photo',
    })) as { stepId: string };
    return made.stepId;
  };
  const steps: Record<string, string> = {};
  for (const kind of ['live', 'none', 'baked'] as const) {
    steps[kind] = await make(kind);
    await idle(page, 120_000);
  }
  console.log('S-23 masks:', JSON.stringify(steps));
  const order = [
    'live',
    'baked',
    'none',
    'baked',
    'live',
    'none',
    'none',
    'live',
    'baked',
  ];
  const times: Record<string, number[]> = { live: [], baked: [], none: [] };
  for (const kind of order) {
    for (const each of Object.keys(steps)) {
      await call(page, 'set_hidden', {
        photoId: null,
        id: steps[each],
        hidden: each !== kind,
      });
    }
    await call(page, 'select', { photoId: null, id: steps[kind], same: null });
    await idle(page, 120_000);
    const gaps = await dragged(page);
    times[kind].push(gaps[Math.floor(gaps.length / 2)]);
  }
  for (const [kind, medians] of Object.entries(times)) {
    const sorted = [...medians].sort((a, b) => a - b);
    console.log(
      `S-23 dragging exposure, mask ${kind}: pictures ${sorted[1].toFixed(0)} ms apart (${medians.map((each) => each.toFixed(0)).join(' ')})`,
    );
  }
});

test('filling from around: a place, a wide one, and specks', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page, 120_000);
  const [w, h] = SIZE;
  const rect = (x: number, y: number, width: number, height: number) => ({
    kind: 'rect',
    xy: [x / w, y / h, width / w, height / h],
  });
  for (const [name, args] of [
    ['400 × 400', rect(1800, 1200, 400, 400)],
    ['1800 × 1200', rect(1800, 1200, 1800, 1200)],
    [
      'a color all over',
      {
        kind: 'color',
        xy: [0.5, 0.2],
        tolerance: 40,
        contiguous: false,
      },
    ],
  ] as const) {
    await selectArea(page, args);
    await edgeThere(page);
    await selectionAgain(page);
    await doWork(page, 'fill');
    await page.locator('[data-fill-way="around"]').click();
    await watch(page);
    await page.getByRole('button', { name: 'Apply' }).click();
    const { landed, first, full, held } = await noted(page);
    console.log(
      `S-23 from around, ${name}: in ${landed}, first picture ${first}, all of it ${full}, window held ${held} ms`,
    );
    await undone(page, 0);
  }
});

/** From the next press on: until the stage has the picture it has now, and until nothing is worked out any more. */
const back = (page: Page) =>
  page.evaluate(() => {
    const small = new OffscreenCanvas(48, 32).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const picture = () => {
      const stage = [
        ...document.querySelectorAll<HTMLCanvasElement>(
          '[data-stage] canvas[role="img"]',
        ),
      ].at(-1);
      if (!stage?.width) return '';
      small.clearRect(0, 0, 48, 32);
      small.drawImage(stage, 0, 0, 48, 32);
      return small.getImageData(0, 0, 48, 32).data.join();
    };
    const was = picture();
    const seen = { picture: 0, free: 0 };
    Object.assign(window, {
      __back: seen,
      __press: () => {
        const start = () => {
          for (const type of ['pointerup', 'keydown']) {
            window.removeEventListener(type, start, true);
          }
          const from = performance.now();
          const look = () => {
            const at = performance.now() - from;
            if (!seen.picture && picture() === was) seen.picture = at;
            if (!document.querySelector('[aria-busy="true"]')) seen.free = at;
            if (!seen.picture || !seen.free) requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        };
        for (const type of ['pointerup', 'keydown']) {
          window.addEventListener(type, start, true);
        }
      },
    });
  });

test('a wide fill from around, left while it goes', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page, 120_000);
  const [w, h] = SIZE;
  for (const how of ['Stop', 'Undo'] as const) {
    const times: { picture: number; free: number }[] = [];
    for (let round = 0; round < 5; round++) {
      await selectArea(page, {
        kind: 'rect',
        xy: [1800 / w, 1200 / h, 1800 / w, 1200 / h],
      });
      await edgeThere(page);
      await selectionAgain(page);
      await idle(page, 120_000);
      await back(page);
      await doWork(page, 'fill');
      await page.locator('[data-fill-way="around"]').click();
      await page.getByRole('button', { name: 'Apply' }).click();
      // The photo's own fill is on its way: the pill says how far.
      await expect(pill(page)).toContainText(/\d+%/, { timeout: 60_000 });
      await page.waitForTimeout(400 * round);
      await page.evaluate(() =>
        (window as unknown as { __press: () => void }).__press(),
      );
      if (how === 'Undo') await page.keyboard.press('ControlOrMeta+z');
      else await pill(page).getByRole('button', { name: 'Stop' }).click();
      await page.waitForFunction(() => {
        const { __back: seen } = window as unknown as {
          __back: { picture: number; free: number };
        };
        return seen.picture && seen.free;
      });
      times.push(
        await page.evaluate(
          () =>
            (
              window as unknown as {
                __back: { picture: number; free: number };
              }
            ).__back,
        ),
      );
      expect(await toolsNow(page)).toEqual([]);
    }
    const all = (key: 'picture' | 'free') =>
      times.map((each) => each[key].toFixed(0)).join(' ');
    console.log(
      `S-23 a wide fill left by ${how}: the photo again after ${all('picture')}, nothing worked out after ${all('free')} ms`,
    );
  }
});
