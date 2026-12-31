import { readFileSync, writeFileSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import {
  at100,
  edgeSlider,
  hairy,
  lookAs,
  refineIt,
  selectDisc,
  viewOf,
} from '../masks/refined';
import { areaStage, blank, onScreen, type XY } from '../selection/area-draw';
import {
  useSelection as changeSelection,
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
} from '../selection/selection';
import { share, tellMoves as tell, traced } from './traced';

/*
 * What refining the edge of a selection costs (docs/build/items/S-22.md),
 * on 24 and 101 MP with 200 strokes on it, 200–1,200 px long, in a photo
 * with a camera's noise: each move of a hand in the window, how soon what
 * is shown follows it, how long the whole takes once it rests, and what
 * memory all of it is. Run by hand, alone on the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/refine-edge --project=bench
 *
 * or three times over, as one table: `bash scripts/s22-speed.sh`.
 *
 * In a window of a Mac's screen, two of its pixels to a CSS px: four times
 * as many are drawn as in one of the project's.
 */

test.use({
  deviceScaleFactor: 2,
  launchOptions: {
    args: [
      // The project's own: a list given here takes their place.
      '--use-angle=metal',
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
      '--force-device-scale-factor=2',
    ],
  },
});

test.beforeEach(async ({ page }) => {
  test.setTimeout(240_000);
  const [ratio, width, height] = await page.evaluate(() => [
    window.devicePixelRatio,
    window.innerWidth,
    window.innerHeight,
  ]);
  expect(ratio).toBe(2);
  console.log(
    `S-22 screen: ${ratio} of its pixels to a CSS px, the window ${width} × ${height}`,
  );
});

const SIZE: XY = [6000, 4000];
const BIG: XY = [8700, 11600];
const px = (pixels: number, [w, h]: XY) => (100 * pixels) / Math.min(w, h);

/** How far off a pixel's colors are, of 255: a photo taken indoors. */
const NOISE = 3;

/** Strokes round the disc, 10–300 px in radius and 200–1,200 long, every one over the next. */
function strokes(count: number, [w, h]: XY, seed = 7) {
  let now = seed;
  const next = () => {
    now = (Math.imul(now, 1103515245) + 12345) & 0x7fffffff;
    return (now >> 8) / 0x7fffff;
  };
  return Array.from({ length: count }, (_, i) => {
    const turn = (i / count) * Math.PI * 2;
    const radius = 10 * 30 ** next();
    const far = 245 + 25 * next();
    // As the photo is drawn, 1,200 across.
    const long = ((200 + 1000 * next()) * 1200) / w / far;
    const pieces = Math.max(2, Math.round(long / 0.05));
    const at = (by: number) => [
      (600 + far * Math.cos(turn + by)) / 1200,
      (420 + far * Math.sin(turn + by)) / 800,
    ];
    return {
      brush: i % 9 === 8 ? 'add' : i % 13 === 12 ? 'take' : 'find',
      size: px(2 * (i % 9 === 8 || i % 13 === 12 ? 12 : radius), [w, h]),
      points: Array.from({ length: pieces + 1 }, (_, k) =>
        at((long * k) / pieces),
      ).flat(),
    };
  });
}

/** Once the photo rests, and its whole mask is drawn. */
const whole = (page: Page, timeout = 120_000) =>
  expect(viewOf(page)).not.toHaveAttribute('data-live', /.*/, { timeout });

/** What follows a hand: a view of the edge, or the line round a selection its box moves. */
type Following = 'view' | 'line';

/** Notes how long after a move of the hand what follows it is where it is. */
const follow = (page: Page, what: Following) =>
  (what === 'view' ? viewOf(page) : edgeOf(page)).evaluate((view, what) => {
    const says = what === 'view' ? 'data-refined-view' : 'data-selection-edge';
    const own = window as unknown as { __late: number[]; __stop?: () => void };
    own.__stop?.();
    own.__late = [];
    let since: number | null = null;
    let coming = false;
    // Each move is waited for before the next.
    const move = () => {
      since = performance.now();
      // A brush hears of it before this does.
      coming = view.getAttribute(says) === 'coming';
    };
    window.addEventListener('pointermove', move, true);
    const seen = new MutationObserver(() => {
      const state = view.getAttribute(says);
      if (since === null) return;
      if (state === 'coming') coming = true;
      else if ((state === 'near' || state === 'there') && coming) {
        own.__late.push(performance.now() - since);
        since = null;
        coming = false;
      }
    });
    seen.observe(view, { attributeFilter: [says] });
    own.__stop = () => {
      seen.disconnect();
      window.removeEventListener('pointermove', move, true);
    };
  }, what);

/** Each place after the last is shown; how late each was, told. `pause`: how long the hand stands still before each, in ms. */
async function followed(
  page: Page,
  what: string,
  places: XY[],
  { pause = 0, by = 'view' }: { pause?: number; by?: Following } = {},
) {
  await follow(page, by);
  const count = () =>
    page.evaluate(
      () => (window as unknown as { __late: number[] }).__late.length,
    );
  for (const [i, place] of places.entries()) {
    // Not as long each time: what it does as it stands still is met anywhere.
    if (pause) await page.waitForTimeout(pause * (1 + i / places.length));
    const before = await count();
    await page.mouse.move(...place);
    await expect
      .poll(count, { intervals: [10], timeout: 1000 })
      .toBeGreaterThan(before)
      // A move that changes nothing shows nothing.
      .catch(() => undefined);
  }
  const late = (
    await page.evaluate(
      () => (window as unknown as { __late: number[] }).__late,
    )
  ).sort((a, b) => a - b);
  console.log(
    `S-22 ${what}: shown after a move, ${late.length} of ${places.length} that changed it, median ${share(late, 0.5).toFixed(0)} ms, p95 ${share(late, 0.95).toFixed(1)} ms, most ${late.at(-1)?.toFixed(0)} ms`,
  );
  expect.soft(share(late, 0.95), `${what}: shown, p95`).toBeLessThan(100);
}

/** From letting go until the whole of it is there. */
async function rested(page: Page, what: string, most?: number) {
  const took = viewOf(page).evaluate(
    (view) =>
      new Promise<number>((resolve) => {
        const from = performance.now();
        const look = () => {
          const { live, refinedView } = (view as HTMLElement).dataset;
          if (live === undefined && refinedView === 'there') {
            resolve(performance.now() - from);
          } else requestAnimationFrame(look);
        };
        // Its edit first.
        setTimeout(look, 30);
      }),
  );
  await page.mouse.up();
  const ms = await took;
  console.log(`S-22 ${what}: the whole of it after ${ms.toFixed(0)} ms`);
  if (most) expect.soft(ms, `${what}: the whole`).toBeLessThan(most);
}

/** The most of the machine's memory the page's process took since it was told to forget. */
async function memory(browser: Browser) {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const pids = processInfo
    .filter(({ type }) => type === 'renderer')
    .map(({ id }) => id);
  const read = (key: string) =>
    Math.max(
      ...pids.map((pid) => {
        const status = readFileSync(`/proc/${pid}/status`, 'utf8');
        return Number(new RegExp(`${key}:\\s+(\\d+)`).exec(status)?.[1]) / 1024;
      }),
    );
  return {
    now: () => read('VmRSS'),
    most: () => read('VmHWM'),
    forget: () => {
      for (const pid of pids) writeFileSync(`/proc/${pid}/clear_refs`, '5');
    },
  };
}

/** The disc is selected, and the line is round it: a slow machine is long at a run's first photo. */
async function discThere(page: Page) {
  await selectDisc(page, 20);
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there', {
    timeout: 60_000,
  });
  await edgeThere(page);
}

async function opened(page: Page, size: XY, count: number) {
  await hairy(page, size, NOISE);
  await discThere(page);
  await refineIt(page);
  await lookAs(page, 'white');
  const from = Date.now();
  await changeSelection(page, {
    action: 'refine',
    refine: {
      radius: px(50, size),
      decontaminate: 100,
      ...(count ? { strokes: strokes(count, size) } : {}),
    },
  });
  await page.waitForTimeout(100);
  await expect(viewOf(page)).toHaveAttribute('data-refined-view', 'there', {
    timeout: 200_000,
  });
  await whole(page, 200_000);
  console.log(
    `S-22 ${count} strokes on ${size.join('×')}, all worked out: ${Date.now() - from} ms`,
  );
}

const VALUES = [
  'Radius',
  'Even out',
  'Contrast',
  'Soften edge',
  'Move edge',
] as const;

/** Drags a value's slider a few px of the screen, back and forth. */
async function places(page: Page, name: string, count: number): Promise<XY[]> {
  const slider = edgeSlider(page, name);
  const thumb = await slider.boundingBox();
  if (!thumb) throw new Error(`no ${name}`);
  const y = thumb.y + thumb.height / 2;
  const x = thumb.x + thumb.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return Array.from(
    { length: count },
    (_, i): XY => [x + 4 + 14 * Math.abs(Math.sin(i / 7)) + (i % 2), y],
  );
}

for (const zoom of ['fitted', 'at 100%'] as const) {
  const from = async (page: Page) => {
    await opened(page, SIZE, 200);
    if (zoom === 'fitted') return;
    await page.mouse.move(...(await onScreen(page, SIZE, [3000, 900])));
    await at100(page);
  };

  test(`24 MP ${zoom}, 200 strokes on it: five values`, async ({
    page,
    browser,
  }) => {
    await from(page);
    await edgeSlider(page, 'Radius').scrollIntoViewIfNeeded();
    for (const name of VALUES) {
      const moves = await places(page, name, 120);
      await followed(page, `${name}, ${zoom}`, moves.slice(0, 40));
      await followed(
        page,
        `${name}, ${zoom}, each after a pause`,
        moves.slice(40, 80),
        { pause: 150 },
      );
      tell(
        `S-22 ${name}, ${zoom}`,
        await traced(browser, page, async () => {
          for (const place of moves.slice(80)) {
            await page.mouse.move(...place);
            await page.waitForTimeout(16);
          }
        }),
      );
      // Evened out, every stroke is found again: that is told, not held to it.
      await rested(
        page,
        `${name}, ${zoom}`,
        name === 'Radius' ? 1000 : undefined,
      );
      await page.keyboard.press('ControlOrMeta+z');
      await whole(page);
    }
  });

  test(`24 MP ${zoom}, 200 strokes on it: the brush, and the box`, async ({
    page,
    browser,
  }) => {
    await from(page);
    await viewThereNow(page);
    const at = (i: number): XY => [420 + i * 2, 180 + 30 * Math.sin(i / 9)];
    await page.mouse.move(...at(0));
    await page.mouse.down();
    await followed(
      page,
      `the brush, ${zoom}`,
      Array.from({ length: 40 }, (_, i) => at(1 + i)),
    );
    await followed(
      page,
      `the brush, ${zoom}, each after a pause`,
      Array.from({ length: 40 }, (_, i) => at(41 + i)),
      { pause: 150 },
    );
    tell(
      `S-22 the brush, ${zoom}`,
      await traced(browser, page, async () => {
        for (let i = 81; i < 140; i++) {
          await page.mouse.move(...at(i));
          await page.waitForTimeout(16);
        }
      }),
    );
    await rested(page, `a stroke more, ${zoom}`, 1000);

    await page.keyboard.press('Escape');
    await ui(page)
      .column.getByRole('button', { name: 'Transform selection' })
      .click();
    const box = page.locator('[data-transform-area]');
    await expect(box).toBeVisible();
    const stage = await page.locator('[data-stage]').first().boundingBox();
    if (!stage) throw new Error('no stage');
    const [x, y] =
      zoom === 'fitted'
        ? await onScreen(page, SIZE, [3000, 2100])
        : [stage.x + stage.width / 2, stage.y + stage.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    const boxAt = (i: number): XY => [x + i, y + 20 * Math.sin(i / 9)];
    await followed(
      page,
      `the box, ${zoom}`,
      Array.from({ length: 40 }, (_, i) => boxAt(1 + i)),
      { by: 'line' },
    );
    tell(
      `S-22 the box, ${zoom}`,
      await traced(browser, page, async () => {
        for (let i = 41; i < 100; i++) {
          await page.mouse.move(...boxAt(i));
          await page.waitForTimeout(16);
        }
      }),
    );
    await page.mouse.up();
  });
}

const viewThereNow = (page: Page) =>
  expect(viewOf(page)).toHaveAttribute('data-refined-view', 'there', {
    timeout: 30_000,
  });

test('24 MP: the memory all of it takes, all strokes found anew, and another photo meanwhile', async ({
  page,
  browser,
}) => {
  await hairy(page, SIZE, NOISE);
  await discThere(page);
  // Only Linux says what a process takes; the rest is told anywhere.
  const kept = process.platform === 'linux' ? await memory(browser) : null;
  await page.waitForTimeout(3000);
  const before = kept?.now() ?? 0;
  kept?.forget();
  await refineIt(page);
  await lookAs(page, 'white');
  const refine = async (values: Record<string, unknown>) => {
    const from = Date.now();
    await changeSelection(page, { action: 'refine', refine: values });
    await page.waitForTimeout(50);
    await whole(page, 200_000);
    await viewThereNow(page);
    return Date.now() - from;
  };
  await refine({ radius: px(50, SIZE), decontaminate: 100 });
  const twenty = await refine({ strokes: strokes(20, SIZE) });
  console.log(`S-22 20 strokes found: ${twenty} ms`);
  expect.soft(twenty, '20 strokes').toBeLessThan(3000);
  // Under all of them the edge is another: each is found again.
  const again = await refine({ even: px(3, SIZE) });
  console.log(`S-22 20 strokes found again, evened out: ${again} ms`);
  expect.soft(again, '20 strokes again').toBeLessThan(3000);
  if (!kept) return;
  console.log(
    `S-22 memory: ${(kept.most() - before).toFixed(0)} MB more at most, ${before.toFixed(0)} before, ${kept.now().toFixed(0)} after`,
  );
  expect.soft(kept.most() - before, 'memory').toBeLessThan(500);
});

test('24 MP: another photo is drawn while all the strokes of this one are found', async ({
  page,
}) => {
  const idOf = async () =>
    (
      (await call(page, 'get_photo', { photoId: null, detail: null })) as {
        photoId: string;
      }
    ).photoId;
  await hairy(page, SIZE, NOISE);
  const own = await idOf();
  await blank(page, 1200, 800);
  const other = await idOf();
  await call(page, 'show', { what: 'photo', photoId: own });
  await discThere(page);
  /** How long a look at the other photo takes, again and again until `done`. */
  const looks = async (done: () => boolean) => {
    const took: number[] = [];
    while (!done()) {
      const from = Date.now();
      await call(page, 'sample', {
        photoId: other,
        points: [{ x: 0.2 + 0.001 * (took.length % 100), y: 0.5 }],
        size: null,
        region: null,
        upTo: null,
      });
      took.push(Date.now() - from);
    }
    return took.sort((a, b) => a - b);
  };
  let left = 20;
  const still = await looks(() => left-- <= 0);
  let there = false;
  const finding = changeSelection(page, {
    photoId: own,
    action: 'refine',
    refine: { radius: px(50, SIZE), strokes: strokes(200, SIZE) },
  })
    .then(() => maskOf(page))
    .then(() => {
      there = true;
    });
  const meanwhile = await looks(() => there);
  await finding;
  console.log(
    `S-22 another photo: ${share(still, 0.5)} ms as nothing else is done, ${meanwhile.length} looks meanwhile, median ${share(meanwhile, 0.5)}, p95 ${share(meanwhile, 0.95)}, most ${meanwhile.at(-1)} ms`,
  );
  expect.soft(share(meanwhile, 0.95), 'another photo').toBeLessThan(100);
});

test('101 MP fitted: the brush, the radius, and the widest of it', async ({
  page,
  browser,
}) => {
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  await blank(page, ...BIG);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'ellipse',
      fill: '#5a3320',
      placement: { x: 0.2, y: 0.25, width: 0.6, height: 0.45, rotation: 0 },
    },
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await changeSelection(page, { action: 'deselect' }).catch(() => undefined);
  // So large a photo takes a slow machine a while to draw.
  await expect(
    page.locator('[data-stage][aria-busy="true"]:not([inert] *)'),
  ).toHaveCount(0, { timeout: 90_000 });
  await selectArea(page, { kind: 'ellipse', xy: [0.19, 0.24, 0.62, 0.47] });
  await edgeThere(page);
  await refineIt(page);
  await lookAs(page, 'white');
  const moves = await places(page, 'Radius', 60);
  await followed(page, 'Radius, 101 MP', moves.slice(0, 20));
  tell(
    'S-22 Radius, 101 MP',
    await traced(browser, page, async () => {
      for (const place of moves.slice(20)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
  );
  await rested(page, 'Radius, 101 MP', 3000);
  const from = Date.now();
  await changeSelection(page, {
    action: 'refine',
    refine: { radius: px(250, BIG) },
  });
  await page.waitForTimeout(50);
  await whole(page);
  const took = Date.now() - from;
  console.log(`S-22 radius 250 on 101 MP: ${took} ms`);
  expect.soft(took, 'radius 250').toBeLessThan(3000);
  await ui(page).column.locator('[data-brush="find"]').click();
  await areaStage(page).focus();
  const top = await onScreen(page, BIG, [3000, 3100]);
  await page.mouse.move(...top);
  await page.mouse.down();
  const at = (i: number): XY => [top[0] + i * 1.2, top[1] - i * 0.3];
  await followed(
    page,
    'the brush, 101 MP',
    Array.from({ length: 40 }, (_, i) => at(1 + i)),
  );
  tell(
    'S-22 the brush, 101 MP',
    await traced(browser, page, async () => {
      for (let i = 41; i < 100; i++) {
        await page.mouse.move(...at(i));
        await page.waitForTimeout(16);
      }
    }),
  );
  await rested(page, 'a stroke more, 101 MP', 3000);
});
