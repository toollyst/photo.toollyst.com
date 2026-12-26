import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { nameIn } from '../compare';
import { fill, sliderOf } from '../develop';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { historyOf, openHistory, tabOf } from '../history';
import { traced } from './traced';

/*
 * What the history and the comparing cost (docs/build/items/S-18.md,
 * criterion 9) on 24 MP under 30 layers: each time by the page's own clock,
 * from the press to the frame it is seen in, two ways in turn. Not a test:
 * run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/compare-history --project=bench
 */

test.beforeEach(() => test.setTimeout(170_000));

/** How often each is taken in one go; the machine is let go between two. */
const ROUNDS = Number(process.env.ROUNDS ?? 2);

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 90_000,
  });

const median = (times: number[]) => {
  const sorted = [...times].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[half]
    : (sorted[half - 1] + sorted[half]) / 2;
};

const tell = (what: string, times: number[]) =>
  console.log(
    `S-18 ${what}: median ${median(times).toFixed(0)} ms (${times.map((t) => t.toFixed(0)).join(' ')})`,
  );

/** Two ways taken in turn, and how much longer the first is. */
function against(what: string, one: number[], other: number[], most: number) {
  const more = (median(one) / median(other) - 1) * 100;
  tell(`${what}, one`, one);
  tell(`${what}, other`, other);
  console.log(
    `S-18 ${what}: ${more.toFixed(1)}% longer than the other (at most ${most}%)`,
  );
}

type Seen = { at: number; what: string };

/** From now on the page writes down each press, and each frame the stage's picture or the look over it changes in. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen: Seen[] = [];
    Object.assign(window, { __seen: seen });
    for (const type of [
      'keydown',
      'keyup',
      'pointerdown',
      'pointermove',
      'pointerup',
      'click',
    ]) {
      window.addEventListener(
        type,
        (event) => seen.push({ at: event.timeStamp, what: type }),
        true,
      );
    }
    // The photo is another picture once its canvas is drawn on.
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...given: unknown[]
    ) {
      if (this.canvas.closest('[data-stage-now] [data-image]')) {
        seen.push({ at: performance.now(), what: 'now' });
      }
      return Reflect.apply(drawImage, this, given);
    };
    // A look is seen from the frame it covers the photo in.
    let look = false;
    const each = () => {
      const over = !!document.querySelector('[data-look][data-shown]');
      if (over !== look) {
        seen.push({ at: performance.now(), what: over ? 'look' : 'gone' });
      }
      look = over;
      requestAnimationFrame(each);
    };
    each();
  });

/** What was written down, and an empty page for the next. */
const read = (page: Page) =>
  page.evaluate(() => {
    const all = (window as unknown as { __seen: Seen[] }).__seen;
    return all.splice(0);
  });

/** Another picture of the photo is on the stage since the last reading. */
const drawn = (page: Page) =>
  page.waitForFunction(
    () =>
      (window as unknown as { __seen: Seen[] }).__seen.some(
        ({ what }) => what === 'now',
      ),
    null,
    { timeout: 30_000, polling: 'raf' },
  );

/** From the last `press` to the first `what` after it; -1: there was none. */
function between(seen: Seen[], press: string, what: string) {
  const from = seen.findLast((each) => each.what === press)?.at;
  if (from === undefined) throw new Error(`no ${press}`);
  const to = seen.find((each) => each.what === what && each.at >= from)?.at;
  return to === undefined ? -1 : to - from;
}

/** 24 MP under 30 layers, the photo itself selected. */
async function open(page: Page) {
  const started = Date.now();
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await settle(page);
  await call(page, 'run', {
    code: `
      await photo.addLayer({ photoId: null, toolId: 'layer:adjust', values: { exposure: 12 }, layerId: null });
      for (let i = 0; i < 29; i++) {
        const box = { x: 0.03 + (i % 10) * 0.09, y: 0.1 + Math.floor(i / 10) * 0.25, width: 0.07, height: 0.1, rotation: i * 3 };
        await photo.addLayer(i % 3 === 0
          ? { photoId: null, toolId: 'layer:text', values: { text: 'Layer ' + i, position: 'free', placement: box }, layerId: null }
          : { photoId: null, toolId: 'layer:shape', values: { placement: box, fill: '#' + (0x335577 + i * 4097).toString(16) }, layerId: null });
      }
    `,
    timeoutSeconds: null,
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  await settle(page);
  console.log(`S-18 24 MP under 30 layers, open in ${Date.now() - started} ms`);
}

/** `count` edits, each of its own: the color of a shape on top. */
async function editMany(page: Page, count: number) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    placement: { x: 0.4, y: 0.75, width: 0.2, height: 0.2, rotation: 0 },
  });
  await page.evaluate(
    async ({ stepId, count }) => {
      const { callTool } = (
        window as unknown as {
          __photoE2E: {
            callTool(n: string, a: unknown, m: string): Promise<unknown>;
          };
        }
      ).__photoE2E;
      for (let i = 0; i < count; i++) {
        const fill = `#${(0x100000 + ((i * 7919) % 0xefffff)).toString(16)}`;
        await callTool(
          'set_values',
          { photoId: null, stepId, values: { fill } },
          'auto',
        );
      }
    },
    { stepId, count },
  );
  await idle(page);
}

for (const edits of [100, 1000]) {
  test(`the history of ${edits} edits opened, scrolled and pressed`, async ({
    page,
    browser,
  }) => {
    await open(page);
    await editMany(page, edits);
    // Its work is written, with its small picture for Recent: a stop of its own, with any edit.
    await page.waitForTimeout(3000);
    const tab = tabOf(page, 'history');
    const longest = async (what: string, act: () => Promise<void>) => {
      const all = await traced(browser, page, async () => {
        await page.mouse.move(640, 300);
        await act();
      });
      // From the first move on: what starts the trace is a task, too.
      const tasks = all.tasks.filter(({ at }) => at >= all.moves[0]);
      const took = Math.max(...tasks.map((task) => task.took));
      const ran = Math.max(...tasks.map((task) => task.ran));
      console.log(
        `S-18 ${edits} edits, ${what}: longest task ${took.toFixed(1)} ms, of it run ${ran.toFixed(1)} ms`,
      );
      expect.soft(took, what).toBeLessThan(50);
    };
    await longest('opened', async () => {
      await tab.click();
      await page.waitForTimeout(600);
    });
    const { entries } = historyOf(page);
    await longest('scrolled', async () => {
      await entries.hover();
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, i < 30 ? 400 : -300);
        await page.waitForTimeout(16);
      }
      await page.waitForTimeout(200);
    });
    await longest('an edit pressed', async () => {
      await entries
        .getByRole('listitem')
        .nth(6)
        .locator('button')
        .first()
        .click();
      await page.waitForTimeout(800);
    });
    await idle(page);
  });
}

test('a hundred edits back at once, and one', async ({ page }) => {
  await open(page);
  await editMany(page, 260);
  await openHistory(page);
  await watch(page);
  const { entries } = (await call(page, 'history', {
    photoId: null,
    action: 'list',
    limit: 400,
  })) as { entries: { entryId: string }[] };
  const ids = entries.map(({ entryId }) => entryId);
  const go = (index: number) =>
    call(page, 'history', {
      photoId: null,
      action: 'go',
      entryId: ids[index],
    });
  const list = historyOf(page).entries;
  const hundred: number[] = [];
  const one: number[] = [];
  for (let i = 0; i < ROUNDS; i++) {
    const to = 40 + i * 20;
    await go(to + 100);
    await idle(page);
    // The newest is on top: its line, a hundred under the one the photo is at.
    const place = ids.length - to;
    await list.evaluate((el, place) => {
      let at = el.parentElement;
      while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) {
        at = at.parentElement;
      }
      at?.scrollTo({ top: place * 30 - 150 });
    }, place);
    const line = list.locator(`li[aria-posinset="${place}"] button`).first();
    await line.hover();
    await settle(page);
    await read(page);
    await line.click();
    await drawn(page);
    hundred.push(between(await read(page), 'click', 'now'));
    await idle(page);

    await go(to + 10 + 1);
    await idle(page);
    await settle(page);
    await read(page);
    await page.keyboard.press('ControlOrMeta+z');
    await drawn(page);
    one.push(between(await read(page), 'keydown', 'now'));
    await idle(page);
  }
  against('100 edits at once against one ⌘Z', hundred, one, 20);
});

test('the exposure dragged with the history open, and closed', async ({
  page,
}) => {
  await open(page);
  await editMany(page, 100);
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await watch(page);
  // Each frame of the window: how long after the one before.
  await page.evaluate(() => {
    const frames: number[] = [];
    Object.assign(window, { __frames: frames });
    const each = (at: number) => {
      frames.push(at);
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  });
  const frames = () =>
    page.evaluate(() =>
      (window as unknown as { __frames: number[] }).__frames.splice(0),
    );
  type How = Record<'open' | 'closed', number[]>;
  const frame: How = { open: [], closed: [] };
  const work: How = { open: [], closed: [] };
  const picture: How = { open: [], closed: [] };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const worked = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return (
      (metrics.find(({ name }) => name === 'TaskDuration')?.value ?? 0) * 1000
    );
  };
  const MOVES = 150;
  for (let i = 0; i < ROUNDS * 2; i++) {
    // Open first, then closed first: neither has the quieter half.
    for (const how of i % 2
      ? (['closed', 'open'] as const)
      : (['open', 'closed'] as const)) {
      await tabOf(page, how === 'open' ? 'history' : 'layers').click();
      await settle(page);
      const slider = sliderOf(page, 'Exposure');
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      if (!box) throw new Error('no slider');
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * 0.55, y);
      await page.mouse.down();
      await frames();
      const start = await worked();
      for (let n = 0; n < MOVES; n++) {
        const at = 0.55 + 0.35 * Math.sin((n + i) / 12);
        await page.mouse.move(box.x + box.width * at, y);
      }
      work[how].push(((await worked()) - start) / MOVES);
      const gaps = (await frames()).map((at, n, all) => at - all[n - 1]);
      frame[how].push(
        gaps.slice(1).reduce((a, b) => a + b, 0) / (gaps.length - 1),
      );
      await read(page);
      await page.mouse.up();
      await drawn(page);
      picture[how].push(between(await read(page), 'pointerup', 'now'));
      await idle(page);
    }
  }
  against('a frame, the history open', frame.open, frame.closed, 10);
  against('the window’s work a move', work.open, work.closed, 10);
  against('the picture once let go of', picture.open, picture.closed, 10);
});

/** Presses `\\` for `ms`, and what was seen of it. */
async function press(page: Page, ms = 700) {
  await read(page);
  await page.keyboard.down('Backslash');
  await page.waitForTimeout(ms);
  await page.keyboard.up('Backslash');
  await settle(page);
  return between(await read(page), 'keydown', 'look');
}

const letGo = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement).blur());

test('the photo as it was: at once, and a snapshot’s once it is drawn', async ({
  page,
}) => {
  // What the render worker is asked to draw for a look back.
  await page.addInitScript(() => {
    const asked = { looks: 0 };
    Object.assign(window, { __asked: asked });
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: { type?: string },
      ...rest: unknown[]
    ) {
      if (message?.type === 'look') asked.looks += 1;
      return Reflect.apply(postMessage, this, [message, ...rest]);
    };
  });
  await open(page);
  await watch(page);
  const looks = () =>
    page.evaluate(
      () => (window as unknown as { __asked: { looks: number } }).__asked.looks,
    );
  await letGo(page);
  const opened: number[] = [];
  for (let i = 0; i < 6; i++) opened.push(await press(page));
  tell('the photo as it was opened, from the first press', opened);

  await call(page, 'snapshots', {
    photoId: null,
    action: 'take',
    snapshotId: null,
    name: 'Kept',
  });
  await fill(page, 'Contrast', 30);
  await idle(page);
  const history = await openHistory(page);
  const chip = historyOf(page).chip('Kept');
  await chip.hover();
  await chip.getByRole('button', { name: 'More about Kept' }).click();
  const before = await looks();
  await page.getByRole('menuitem', { name: 'Compare with this' }).click();
  await page.keyboard.press('Escape');
  await letGo(page);
  await expect(history).toBeVisible();
  // Tapped, 0.1 s on and 0.1 s off.
  await read(page);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.down('Backslash');
    await page.waitForTimeout(100);
    await page.keyboard.up('Backslash');
    await page.waitForTimeout(100);
  }
  const taps = await read(page);
  const first = taps.find(({ what }) => what === 'look');
  const presses = taps.filter(({ what }) => what === 'keydown');
  console.log(
    `S-18 tapped on a snapshot: first seen ${first ? (first.at - presses[0].at).toFixed(0) : 'never'} ms after the first tap, drawn ${(await looks()) - before} times`,
  );
  const again: number[] = [];
  for (let i = 0; i < 6; i++) again.push(await press(page, 400));
  tell('a snapshot, once it is drawn', again);
  console.log(`S-18 a snapshot: drawn ${(await looks()) - before} times`);
});

test('without a value, against the value dragged to where it starts', async ({
  page,
}) => {
  await open(page);
  await watch(page);
  const held: Record<string, number[]> = { value: [], group: [], again: [] };
  const set: Record<string, number[]> = { value: [], group: [] };
  const name = await nameIn(page, 'Light', 'Exposure');
  const group = ui(page).column.getByRole('region', {
    name: 'Light',
    exact: true,
  });
  const hold = async (of: ReturnType<Page['locator']>, x = 8) => {
    const box = await of.boundingBox();
    if (!box) throw new Error('nothing to hold');
    await page.mouse.move(box.x + x, box.y + box.height / 2);
    await read(page);
    await page.mouse.down();
    await expect(page.locator('[data-look][data-shown]')).toHaveCount(1, {
      timeout: 30_000,
    });
    await settle(page);
    await page.mouse.up();
    await settle(page);
    return Math.max(0, between(await read(page), 'pointerdown', 'look') - 250);
  };
  for (let i = 0; i < ROUNDS; i++) {
    // Another photo each time, so no picture of it is there yet.
    await fill(page, 'Contrast', 5 + i * 4);
    await fill(page, 'Exposure', 20 + i);
    await idle(page);
    held.value.push(await hold(name));
    held.again.push(await hold(name));

    await fill(page, 'Contrast', 6 + i * 4);
    await idle(page);
    const thumb = await sliderOf(page, 'Exposure')
      .locator('[data-slot="slider-thumb"], [role="slider"]')
      .first()
      .boundingBox();
    const track = await sliderOf(page, 'Exposure').boundingBox();
    if (!thumb || !track) throw new Error('no slider');
    const y = thumb.y + thumb.height / 2;
    await page.mouse.move(thumb.x + thumb.width / 2, y);
    await page.mouse.down();
    await read(page);
    // Its middle is 0: the value is a step from it at the most.
    await page.mouse.move(track.x + track.width / 2, y);
    await drawn(page);
    set.value.push(between(await read(page), 'pointermove', 'now'));
    await page.mouse.up();
    await idle(page);

    await fill(page, 'Contrast', 7 + i * 4);
    await fill(page, 'Exposure', 20 + i);
    await idle(page);
    held.group.push(await hold(group.locator('h3 button'), 14));
    await read(page);
    await group.getByRole('button', { name: 'Reset light settings' }).click();
    await drawn(page);
    set.group.push(between(await read(page), 'click', 'now'));
    await idle(page);
  }
  against('without a value, past 250 ms', held.value, set.value, 10);
  against('without a group, past 250 ms', held.group, set.group, 10);
  tell('the same value again, past 250 ms', held.again);
});

test('the first picture of a slider right after a short press', async ({
  page,
}) => {
  await open(page);
  await watch(page);
  const after: Record<'plain' | 'name' | 'group', number[]> = {
    plain: [],
    name: [],
    group: [],
  };
  const label = await nameIn(page, 'Light', 'Exposure');
  const color = ui(page)
    .column.getByRole('region', { name: 'Color', exact: true })
    .locator('h3 button');
  const press = async (of: ReturnType<Page['locator']>) => {
    const box = await of.boundingBox();
    if (!box) throw new Error('nothing to press');
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    // As long as a press is, past the 100 ms a look is got ready from.
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  let value = 0;
  for (let i = 0; i < ROUNDS; i++) {
    for (const how of ['plain', 'name', 'group'] as const) {
      const slider = sliderOf(page, 'Exposure');
      const track = await slider.boundingBox();
      if (!track) throw new Error('no slider');
      if (how === 'name') await press(label);
      if (how === 'group') await press(color);
      value = (value + 1) % 7;
      const y = track.y + track.height / 2;
      await page.mouse.move(track.x + track.width * (0.55 + value * 0.05), y);
      await page.mouse.down();
      await drawn(page);
      after[how].push(between(await read(page), 'pointerdown', 'now'));
      await page.mouse.up();
      await idle(page);
      await read(page);
    }
  }
  against('after a short press of the name', after.name, after.plain, 10);
  against('after a group folded', after.group, after.plain, 10);
});
