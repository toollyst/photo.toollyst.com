import { goTo, openMotion, panel, poseBox, withPost } from '../canvas/motion';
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
  const box = await poseBox(page).boundingBox();
  if (!box) throw new Error('no box');
  await page.evaluate(() => {
    const took: number[] = [];
    Object.assign(window, { took });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) took.push(e.duration);
    }).observe({ type: 'longtask' });
    let last = performance.now();
    const frames: number[] = [];
    Object.assign(window, { frames });
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 0; i < 60; i++) {
    await page.mouse.move(
      box.x + box.width / 2 + i,
      box.y + box.height / 2 + i / 2,
    );
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  const { took, frames } = await page.evaluate(() => {
    const w = window as unknown as { took: number[]; frames: number[] };
    return { took: w.took, frames: w.frames.sort((a, b) => a - b) };
  });
  console.log(
    `dragged: long tasks ${took.join()}; frames middle ${frames[frames.length >> 1].toFixed(1)}, 95% ${frames[Math.floor(frames.length * 0.95)].toFixed(1)}, longest ${frames.at(-1)?.toFixed(1)}`,
  );
  const at = Date.now();
  const file = await exported(page, { format: 'mp4' });
  console.log(
    `mp4 in ${((Date.now() - at) / 1000).toFixed(1)} s`,
    JSON.stringify(Object.keys(file ?? {})),
  );
  expect(missed).toBeLessThan(3);
});
