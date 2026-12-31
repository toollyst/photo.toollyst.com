import type { Locator } from '@playwright/test';

import {
  clips,
  goTo,
  marks,
  openMotion,
  panel,
  poseBox,
  withPost,
} from '../canvas/motion';
import { call, exported } from '../engine/agent';
import { expect, test } from '../fixtures';

/*
 * How soon the timeline plays, what it misses, and how a drag follows
 * (docs/build/items/N-11.md). Run by hand: `BENCH=1 … --project=bench`.
 */

const NONE = {
  photoId: null,
  id: null,
  track: null,
  key: null,
  motion: null,
  moves: null,
  transition: null,
  amount: null,
  settings: null,
};

type Client = {
  player: () => { time: number; isPlaying: boolean; missed: number };
  momentApart: (t: number) => Promise<unknown>;
};
declare const __photoE2E: Client;

test('a post of eight layers, ten seconds', async ({ page }) => {
  test.setTimeout(600_000);
  const ids = await withPost(page, 8);
  await call(page, 'timeline', {
    ...NONE,
    action: 'settings',
    settings: {
      duration: 10,
      fps: null,
      fadeColor: null,
      height: null,
      format: null,
      quality: null,
    },
  });
  const from = [
    'rise',
    'from-left',
    'pop',
    'turn',
    'fade',
    'grow',
    'fall',
    'shrink',
  ];
  const stay = [
    'zoom-in',
    'drift-left',
    'breathe',
    'sway',
    'drift-up',
    null,
    'spin',
    'zoom-out',
  ];
  for (const [i, id] of ids.entries()) {
    await call(page, 'timeline', {
      ...NONE,
      action: 'moves',
      moves: {
        ids: [id],
        enter: from[i],
        stay: stay[i],
        exit: from[7 - i],
        seconds: null,
        apart: null,
      },
    });
  }
  await call(page, 'timeline', {
    ...NONE,
    action: 'motion',
    id: 'view',
    motion: 'zoom-in',
    amount: 10,
  });
  await openMotion(page);
  await page.waitForTimeout(1500);
  const player = () => page.evaluate(() => __photoE2E.player());
  const began = await page.evaluate(async () => {
    const button = [
      ...document.querySelectorAll<HTMLElement>('[data-motion-panel] button'),
    ].find((b) => b.getAttribute('aria-label')?.startsWith('Play'));
    const from = performance.now();
    button?.click();
    while (!__photoE2E.player().time) await new Promise(requestAnimationFrame);
    return performance.now() - from;
  });
  await page.waitForTimeout(9_800);
  const { missed } = (await player()) ?? {};
  await panel(page).getByRole('button', { name: 'Pause' }).click();
  console.log(`starts in ${began.toFixed(0)} ms, missed ${missed} of 300`);
  for (const t of [0.3, 1, 2.5, 5, 7.7, 9.6]) {
    console.log(
      t,
      JSON.stringify(await page.evaluate((t) => __photoE2E.momentApart(t), t)),
    );
  }
  await goTo(page, 3);
  await call(page, 'select', { photoId: null, id: ids[2], same: null });
  await page.waitForTimeout(500);
  const watched = async (what: string, target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error(`no ${what}`);
    await page.evaluate(() => {
      const took: number[] = [];
      const frames: number[] = [];
      Object.assign(window, { took, frames, isOver: false });
      new PerformanceObserver((list) => {
        for (const { duration } of list.getEntries()) took.push(duration);
      }).observe({ type: 'longtask' });
      let last = performance.now();
      const tick = (now: number) => {
        frames.push(now - last);
        last = now;
        if (!(window as unknown as { isOver: boolean }).isOver) {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 0; i < 60; i++) {
      await page.mouse.move(from.x + i, from.y + i / 2);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    const { took, frames } = await page.evaluate(() => {
      const w = window as unknown as {
        took: number[];
        frames: number[];
        isOver: boolean;
      };
      w.isOver = true;
      return { took: w.took, frames: w.frames.sort((a, b) => a - b) };
    });
    const at = (share: number) =>
      frames[Math.floor((frames.length - 1) * share)].toFixed(1);
    console.log(
      `${what} dragged: long tasks ${took.join() || 'none'}; frames middle ${at(0.5)}, 95% ${at(0.95)}, longest ${at(1)}`,
    );
  };
  await watched('the layer', poseBox(page));
  const top = clips(page).nth(1);
  await watched('its keyframe', marks(page).nth(1));
  await watched('its clip', top);
  const at = Date.now();
  const file = await exported(page, { format: 'mp4' });
  console.log(
    `mp4 in ${((Date.now() - at) / 1000).toFixed(1)} s`,
    JSON.stringify(Object.keys(file ?? {})),
  );
  expect(missed).toBeLessThan(3);
});
