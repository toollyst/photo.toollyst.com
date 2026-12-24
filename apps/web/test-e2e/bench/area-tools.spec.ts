import type { Browser, Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  take,
  type XY,
} from '../area-draw';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { edgeThere, selectArea } from '../selection';

/*
 * What the area tools cost the window (docs/build/items/S-20.md): each move
 * of a drag on 24 and 101 MP, and ten seconds of the line round what is
 * selected. By the browser's own trace of the window's thread, so what a
 * worker does is not in it. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/area-tools --project=bench
 */

test.beforeEach(() => test.setTimeout(240_000));

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

type TraceEvent = {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: { data?: { type?: string }; name?: string };
};

/** The tasks of the page's own thread while `act` runs, and when the pointer moved or a key went down, in ms. */
async function traced(browser: Browser, page: Page, act: () => Promise<void>) {
  await browser.startTracing(page, {
    categories: ['toplevel', 'devtools.timeline', '__metadata'],
  });
  await act();
  const { traceEvents } = JSON.parse(
    (await browser.stopTracing()).toString(),
  ) as { traceEvents: TraceEvent[] };
  const moves = traceEvents.filter(
    ({ name, args }) =>
      name === 'EventDispatch' &&
      /^(pointermove|keydown)$/.test(args?.data?.type ?? ''),
  );
  const main = new Set(
    traceEvents
      .filter(
        ({ name, args }) =>
          name === 'thread_name' && args?.name === 'CrRendererMain',
      )
      .map(({ pid, tid }) => `${pid} ${tid}`),
  );
  // The page's own process: where those came.
  const mine = moves[0] ? `${moves[0].pid} ${moves[0].tid}` : null;
  const tasks = traceEvents
    .filter(
      ({ name, pid, tid, dur }) =>
        name.endsWith('RunTask') &&
        dur !== undefined &&
        (mine ? `${pid} ${tid}` === mine : main.has(`${pid} ${tid}`)),
    )
    .map(({ ts, dur }) => ({ at: ts / 1000, took: (dur ?? 0) / 1000 }))
    .sort((a, b) => a.at - b.at);
  return {
    tasks,
    moves: moves.map(({ ts }) => ts / 1000).sort((a, b) => a - b),
  };
}

const share = (sorted: number[], of: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * of))] ?? 0;

/** What each move cost the window until the next: told, and within the budget. */
function tellMoves(
  what: string,
  { tasks, moves }: Awaited<ReturnType<typeof traced>>,
) {
  const each = moves.map((from, i) => {
    const to = moves[i + 1] ?? from + 16;
    return tasks
      .filter(({ at, took }) => at + took > from && at < to)
      .reduce((sum, { took }) => sum + took, 0);
  });
  const sorted = [...each].sort((a, b) => a - b);
  const longest = Math.max(...tasks.map(({ took }) => took));
  const [mid, p95] = [share(sorted, 0.5), share(sorted, 0.95)];
  console.log(
    `S-20 ${what}: ${moves.length} moves, median ${mid.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, longest task ${longest.toFixed(1)} ms`,
  );
  expect.soft(p95, `${what}: p95 of a move`).toBeLessThan(16);
  expect.soft(longest, `${what}: the longest task`).toBeLessThan(50);
}

/** The mouse along these places of the screen, a frame a move. */
async function along(page: Page, places: XY[], ms = 16) {
  for (const place of places) {
    await page.mouse.move(...place);
    await page.waitForTimeout(ms);
  }
}

const line = (from: XY, to: XY, count: number): XY[] =>
  Array.from({ length: count }, (_, i) => [
    from[0] + ((to[0] - from[0]) * (i + 1)) / count,
    from[1] + ((to[1] - from[1]) * (i + 1)) / count,
  ]);

async function open24(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);
  await settle(page);
}

const SIZE: XY = [6000, 4000];

test('drawing and moving a selection on 24 MP', async ({ page, browser }) => {
  await open24(page);
  const at = (x: number, y: number) => onScreen(page, SIZE, [x, y]);

  await take(page, 'm');
  await page.mouse.move(...(await at(1000, 800)));
  await page.mouse.down();
  const rect = line(await at(1000, 800), await at(4500, 3000), 120);
  tellMoves(
    'a rectangle, 24 MP',
    await traced(browser, page, () => along(page, rect)),
  );
  await page.mouse.up();
  await edgeThere(page);

  const inside = await at(2500, 1800);
  await page.mouse.move(...inside);
  await page.mouse.down();
  const push = line(inside, [inside[0] + 120, inside[1] + 60], 100);
  tellMoves(
    'moving it, 24 MP',
    await traced(browser, page, () => along(page, push)),
  );
  await page.mouse.up();
  await edgeThere(page);

  // An arrow held: a key every 30 ms.
  tellMoves(
    'an arrow held, 24 MP',
    await traced(browser, page, async () => {
      for (let i = 0; i < 100; i++) {
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(30);
      }
    }),
  );
});

test('a lasso of 5,000 points on 24 MP', async ({ page, browser }) => {
  await open24(page);
  await take(page, 'l');
  const box = await photoBox(page);
  const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
  const places = Array.from({ length: 5000 }, (_, i): XY => {
    const turn = (i / 5000) * Math.PI * 2;
    const r = 0.4 * box.height * (1 + 0.08 * Math.sin(turn * 90));
    return [cx + r * Math.cos(turn) * 1.3, cy + r * Math.sin(turn)];
  });
  await page.mouse.move(...places[0]);
  await page.mouse.down();
  await along(page, places.slice(1, 4700), 0);
  // Its last stretch, when it is longest.
  tellMoves(
    'the end of a lasso of 5,000 points, 24 MP',
    await traced(browser, page, () => along(page, places.slice(4700))),
  );
  const closing = await traced(browser, page, async () => {
    await page.mouse.up();
    await page.waitForTimeout(500);
  });
  console.log(
    `S-20 closing it: longest task ${Math.max(...closing.tasks.map(({ took }) => took)).toFixed(1)} ms`,
  );
});

test('the magnetic lasso’s line on 24 MP', async ({ page, browser }) => {
  await open24(page);
  await page.keyboard.press('Shift+L');
  await ui(page)
    .column.getByRole('button', { name: 'Magnetic lasso', exact: true })
    .click();
  await expect(areaStage(page)).toBeVisible();
  const at = (x: number, y: number) => onScreen(page, SIZE, [x, y]);
  await page.mouse.click(...(await at(1400, 1700)));
  await expect(page.locator('[data-first-point]')).toBeVisible();
  const round = [
    ...line(await at(1400, 1700), await at(4800, 1650), 110),
    ...line(await at(4800, 1650), await at(4900, 3500), 60),
  ];
  tellMoves(
    'the magnetic lasso followed, 24 MP',
    await traced(browser, page, () => along(page, round)),
  );
});

test('a rectangle on 101 MP', async ({ page, browser }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  const size: XY = [8700, 11600];
  await blank(page, ...size);
  await idle(page);
  await take(page, 'm');
  const from = await onScreen(page, size, [1200, 1500]);
  const to = await onScreen(page, size, [7000, 9000]);
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    'a rectangle, 101 MP',
    await traced(browser, page, () => along(page, line(from, to, 120))),
  );
  await page.mouse.up();
});

/** The window's work in ten seconds of nothing but the line. */
async function resting(browser: Browser, page: Page) {
  await page.mouse.move(2, 400);
  await page.waitForTimeout(1500);
  const { tasks } = await traced(browser, page, () =>
    page.waitForTimeout(10_000),
  );
  return {
    sum: tasks.reduce((all, { took }) => all + took, 0),
    long: tasks.filter(({ took }) => took > 50).length,
  };
}

/** 24 MP of gray with 100,000 dark squares on it, 5 px across, each apart. */
async function specks(page: Page) {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(6000, 4000);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#c0c0c0';
    context.fillRect(0, 0, 6000, 4000);
    context.fillStyle = '#203040';
    for (let y = 0; y < 250; y++) {
      for (let x = 0; x < 400; x++) {
        context.fillRect(x * 15 + 5, y * 16 + 5, 5, 5);
      }
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    let text = '';
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      text += String.fromCharCode(byte);
    }
    return btoa(text);
  });
  return {
    name: 'specks.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  };
}

const LINES = [
  { what: 'a rectangle, 24 MP', of: 'rect', large: false },
  { what: 'a rectangle, 101 MP', of: 'rect', large: true },
  { what: 'a color in 100,000 pieces, 24 MP', of: 'color', large: false },
] as const;
for (const { what, of, large } of LINES) {
  test(`ten seconds of the line round ${what}`, async ({ page, browser }) => {
    await page.goto('/');
    await page.waitForFunction(() => '__photoE2E' in window);
    if (large) await blank(page, 8700, 11600);
    else if (of === 'color') await openWithPicker(page, [await specks(page)]);
    else await openWithPicker(page, [await largeScene(page)]);
    await idle(page);
    await settle(page);
    const none = await resting(browser, page);
    await selectArea(
      page,
      of === 'rect'
        ? { kind: 'rect', xy: [0.2, 0.2, 0.5, 0.5] }
        : {
            kind: 'color',
            // The middle of the first of them.
            xy: [7.5 / 6000, 7.5 / 4000],
            tolerance: 8,
            contiguous: false,
          },
    );
    await edgeThere(page);
    const now = await resting(browser, page);
    console.log(
      `S-20 the line round ${what}: ${now.sum.toFixed(0)} ms of 10 s (${none.sum.toFixed(0)} without), ${now.long} over 50 ms`,
    );
    expect.soft(now.sum - none.sum).toBeLessThan(100);
    expect.soft(now.long).toBe(0);
  });
}
