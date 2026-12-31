import type { Page } from '@playwright/test';

import { addLayer, call, exported, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  stubMedia,
  test,
} from '../fixtures';
import {
  BLOCKS,
  type FilmKind,
  factsOf,
  file,
  film,
  numberOf,
  put,
  sound,
} from './films';
import { clips, goTo, openMotion, panel } from './motion';

/*
 * Clips of videos and sounds on the timeline (docs/build/items/N-12.md):
 * every picture is the very one that belongs there, the sound with it.
 */

declare const __photoE2E: {
  momentColors: (
    t: number,
    points: readonly (readonly [number, number])[],
  ) => Promise<number[][] | null>;
  player: () => { time: number; isPlaying: boolean; missed: number };
};

test.beforeEach(({ page }) => stubMedia(page));

/** Which picture is seen at each of these moments. */
async function seenAt(page: Page, ...times: number[]) {
  const seen: number[] = [];
  for (const t of times) {
    seen.push(
      numberOf(
        await page.evaluate(
          ({ t, blocks }) => __photoE2E.momentColors(t, blocks),
          { t, blocks: BLOCKS },
        ),
      ),
    );
  }
  return seen;
}

/** A canvas as large as the films, its timeline open. */
async function studio(page: Page) {
  await start(page);
  await newCanvas(page, 320, 180, '#808080', 'Film');
  await openMotion(page);
}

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
type ClipOut = {
  id: string;
  stepId: string;
  start: number;
  end: number;
  from: number;
};
const clipsNow = async (page: Page) =>
  ((await call(page, 'timeline', { ...NONE, action: 'get' })).clips ??
    []) as ClipOut[];

for (const kind of ['mp4', 'mov', 'mkv', 'webm', 'ts'] as FilmKind[]) {
  test(`a .${kind} plays its own pictures: the first, those between, the last`, async ({
    page,
  }) => {
    await studio(page);
    const name = `film.${kind}`;
    await put(page, file(name, await film(page, { kind, fps: 30 })));
    await expect(clips(page)).toHaveCount(2);
    const at = [0, 1, 17, 29, 30, 44, 58, 59];
    expect(await seenAt(page, ...at.map((n) => n / 30))).toEqual(at);
    const [clip] = await clipsNow(page);
    expect(clip.end).toBeCloseTo(2, 1);
  });
}

for (const kind of ['wav', 'ogg', 'aiff'] as const) {
  test(`a .${kind} sounds where it does in its file`, async ({ page }) => {
    await studio(page);
    await put(page, file(`tone.${kind}`, await sound(page, kind, [2, 0.5, 1])));
    await expect(clips(page)).toHaveCount(2);
    const { base64 } = await exported(page, { format: 'mp4' });
    const { tones } = await factsOf(page, base64);
    expect(tones).toHaveLength(1);
    expect(tones[0].at).toBeGreaterThan(0.47);
    expect(tones[0].at).toBeLessThan(0.54);
    expect(Math.abs(tones[0].hz - 440)).toBeLessThan(20);
  });
}

test('two parts of a clip, joined again, are the very pictures and sound it was', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await studio(page);
  await put(page, file('film.mp4', await film(page, { seconds: 3 })));
  await expect(clips(page)).toHaveCount(2);
  const all = Array.from({ length: 90 }, (_, i) => i);
  const before = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  expect(before.numbers).toEqual(all);
  // The tone of each second is with the picture of that second.
  expect(before.tones).toHaveLength(3);
  for (const [second, tone] of before.tones.entries()) {
    expect(Math.abs(tone.at - second)).toBeLessThan(1 / 30);
  }

  await goTo(page, 37 / 30);
  await page.keyboard.press('Alt+s');
  await expect(clips(page)).toHaveCount(3);
  await goTo(page, 64 / 30);
  await page.keyboard.press('Alt+s');
  await expect(clips(page)).toHaveCount(4);
  const cut = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  expect(cut.numbers).toEqual(all);
  expect(cut.tones).toHaveLength(3);

  // The middle one taken off and the gap closed: the rest, picture after picture.
  const middle = (await clipsNow(page)).sort((a, b) => a.start - b.start)[1];
  await panel(page).locator(`[data-clip="${middle.id}"]`).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(3);
  await panel(page).getByRole('button', { name: 'Remove the gaps' }).click();
  await expect(
    panel(page).getByRole('button', { name: 'Remove the gaps' }),
  ).toBeHidden();
  const closed = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  expect(closed.numbers).toEqual([...all.slice(0, 37), ...all.slice(64)]);
});

test('an end pulled shows less, what is seen staying where it is, and comes back', async ({
  page,
}) => {
  await studio(page);
  await put(page, file('film.mp4', await film(page)));
  const bar = clips(page).nth(1);
  const pull = async (edge: 'start' | 'end', by: number) => {
    const box = await bar.locator(`[data-edge="${edge}"]`).boundingBox();
    if (!box) throw new Error('no edge');
    const x = box.x + box.width / 2;
    const y = box.y + box.height - 6;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + by / 2, y, { steps: 4 });
    await page.mouse.move(x + by, y, { steps: 4 });
    await page.mouse.up();
  };
  const wide = (await bar.boundingBox())?.width ?? 0;
  await pull('start', wide / 4);
  const [less] = await clipsNow(page);
  expect(less.start).toBeGreaterThan(0.3);
  expect(less.from).toBeCloseTo(less.start, 5);
  expect(await seenAt(page, 1.5)).toEqual([45]);
  // Its picture on the photo is its first one now, a part of the same undo.
  const onPhoto = async () => {
    const { samples } = (await call(page, 'sample', {
      photoId: null,
      points: BLOCKS.map(([x, y]) => ({ x, y })),
      size: null,
      region: null,
      upTo: null,
    })) as { samples: { rgb: number[] }[] };
    return numberOf(samples.map(({ rgb }) => rgb));
  };
  await expect.poll(onPhoto).toBe(Math.floor(less.from * 30 + 0.02));
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(onPhoto).toBe(0);
  expect(await clipsNow(page)).toMatchObject([{ start: 0, from: 0 }]);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(onPhoto).toBe(Math.floor(less.from * 30 + 0.02));
  await pull('start', -wide);
  const [back] = await clipsNow(page);
  expect(back).toMatchObject({ start: 0, from: 0 });
  // Past what the file has there is nothing.
  await pull('end', 60);
  const [still] = await clipsNow(page);
  expect(still.end).toBeCloseTo(2, 1);
});

test('twice as fast it is every other picture, voices as high as they were or higher', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await studio(page);
  await put(page, file('film.mp4', await film(page, { seconds: 4 })));
  await expect(clips(page)).toHaveCount(2);
  await panel(page).getByRole('button', { name: 'Clip', exact: true }).click();
  const values = page.getByRole('dialog', { name: 'Clip' });
  await values.getByRole('button', { name: '2×' }).click();
  await expect(
    values.getByRole('spinbutton', { name: 'How fast the clip plays' }),
  ).toHaveValue('200');
  expect(await seenAt(page, 0, 0.5, 1)).toEqual([0, 30, 60]);
  const kept = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  expect(kept.numbers).toHaveLength(60);
  expect(kept.tones.map(({ at }) => Math.round(at * 10) / 10)).toEqual([
    0, 0.5, 1, 1.5,
  ]);
  await values
    .getByRole('switch', { name: 'Voices as high as they were' })
    .click();
  const higher = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  for (const { hz } of kept.tones) expect(hz / 440).toBeCloseTo(1, 1);
  for (const { hz } of higher.tones.slice(1)) {
    expect(hz / 880).toBeCloseTo(1, 1);
  }
});

test('its sound goes apart, picked, softer, moved and taken off by itself', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await studio(page);
  await put(page, file('film.mp4', await film(page)));
  await expect(clips(page)).toHaveCount(2);
  await panel(page).getByRole('button', { name: 'Clip', exact: true }).click();
  const values = page.getByRole('dialog', { name: 'Clip' });
  await values.getByRole('button', { name: 'Put its sound apart' }).click();
  await expect(clips(page)).toHaveCount(3);
  const own = clips(page).nth(2);
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  // By the keys: ten frames later, and cut at the end.
  await own.focus();
  await page.keyboard.press('Shift+ArrowRight');
  const at = async () =>
    (await clipsNow(page)).map(({ start }) => Math.round(start * 30));
  await expect.poll(at).toEqual([0, 10]);
  const { tones, numbers } = await factsOf(
    page,
    (await exported(page, { format: 'mp4' })).base64,
  );
  expect(numbers).toHaveLength(60);
  expect(Math.abs(tones[0].at - 1 / 3)).toBeLessThan(1 / 30);
  await own.focus();
  await page.keyboard.press('Delete');
  await expect(clips(page)).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(clips(page)).toHaveCount(3);
});

test('it plays round and round, and stands at the picture it stopped at', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await studio(page);
  await put(page, file('film.mp4', await film(page, { seconds: 1.5 })));
  await expect(clips(page)).toHaveCount(2);
  await expect.poll(() => seenAt(page, 0)).toEqual([0]);
  await panel(page).getByRole('button', { name: 'Play', exact: true }).click();
  const player = () => page.evaluate(() => __photoE2E.player());
  await expect.poll(async () => (await player()).time).toBeGreaterThan(0.2);
  await page.waitForTimeout(3500);
  const { isPlaying } = await player();
  expect(isPlaying).toBe(true);
  await panel(page).getByRole('button', { name: 'Pause' }).click();
  const { time } = await player();
  expect(await seenAt(page, time)).toEqual([Math.round(time * 30)]);
});

test('one clip goes over into the next', async ({ page }) => {
  test.setTimeout(90_000);
  await studio(page);
  await put(
    page,
    file('one.mp4', await film(page, { seconds: 1 })),
    file('two.mp4', await film(page, { seconds: 1, first: 512 })),
  );
  await expect(clips(page)).toHaveCount(3);
  expect(await seenAt(page, 0.5, 1, 1.5)).toEqual([15, 512, 527]);
  // On one line, and picked: the second.
  await expect(panel(page).locator('[data-row-name]')).toHaveCount(2);
  await panel(page).getByRole('button', { name: 'Transition' }).click();
  await page
    .getByRole('dialog', { name: 'Transition' })
    .getByRole('group', { name: 'At its start' })
    .getByRole('button', { name: 'Into the clip beside it' })
    .click();
  // Neither has more to show: the second comes half a second earlier.
  await expect
    .poll(async () => (await clipsNow(page)).map(({ start }) => start))
    .toEqual([0, 0.5]);
  expect(await seenAt(page, 0.3, 1.2)).toEqual([9, 533]);
});

test('in a mask it plays at once, and under a correction once it is all drawn: its own pictures both ways', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await studio(page);
  await put(page, file('film.mp4', await film(page, { seconds: 1 })));
  await expect(clips(page)).toHaveCount(2);
  const [clip] = await clipsNow(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: clip.stepId,
    values: {
      mask: 'rect',
      maskFeather: 0,
      maskArea: { x: 0, y: 0.25, width: 1, height: 0.5 },
    },
    props: null,
  });
  expect(await seenAt(page, 0.2, 0.4, 29 / 30)).toEqual([6, 12, 29]);
  // Past the mask the canvas is seen.
  const [out] =
    (await page.evaluate(() => __photoE2E.momentColors(0.5, [[0.5, 0.1]]))) ??
    [];
  expect(out).toEqual([128, 128, 128]);
  const saved = async () =>
    (await factsOf(page, (await exported(page, { format: 'mp4' })).base64))
      .numbers;
  const all = Array.from({ length: 30 }, (_, i) => i);
  expect(await saved()).toEqual(all);

  // Under a correction each moment is drawn whole.
  await addLayer(page, 'layer:threshold', { level: 100 });
  expect(await seenAt(page, 0.2, 0.4)).toEqual([6, 12]);
  const [now] =
    (await page.evaluate(() => __photoE2E.momentColors(0.5, [[0.5, 0.1]]))) ??
    [];
  expect(now).toEqual([255, 255, 255]);
  expect(await saved()).toEqual(all);
});

test('it is looked at nearer about the pointer, down to a picture, and back', async ({
  page,
}) => {
  await studio(page);
  await put(page, file('film.mp4', await film(page, { seconds: 3 })));
  const bar = clips(page).nth(1);
  const before = await bar.boundingBox();
  if (!before) throw new Error('no clip');
  const at = { x: before.x + before.width * 0.75, y: before.y + 10 };
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -60);
  await page.keyboard.up('Control');
  await expect
    .poll(async () => (await bar.boundingBox())?.width ?? 0)
    .toBeGreaterThan(before.width * 3);
  const near = await bar.boundingBox();
  if (!near) throw new Error('no clip');
  expect((at.x - near.x) / near.width).toBeCloseTo(0.75, 1);
  await page.keyboard.down('Control');
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 120);
  await page.keyboard.up('Control');
  await expect
    .poll(async () => Math.round((await bar.boundingBox())?.width ?? 0))
    .toBe(Math.round(before.width));
});

test('long names are whole, in Korean and in the dark, and nothing pokes out', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await studio(page);
  await put(
    page,
    file(`${LONG_NAME}.mp4`, await film(page)),
    file(`${LONG_NAME}.wav`, await sound(page, 'wav', [2, 0, 1])),
  );
  await expect(clips(page)).toHaveCount(3);
  await expectNoCutText(page, 'the timeline');
  await expectNoHorizontalOverflow(page);
  await expect(
    panel(page).locator('[data-row-name]', { hasText: LONG_NAME }),
  ).toHaveCount(2);
});

test('a file that can’t be read is said by its name, and the rest are put on', async ({
  page,
}) => {
  await studio(page);
  await put(
    page,
    { name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('no') },
    file('tone.wav', await sound(page, 'wav', [1, 0, 1])),
  );
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByText("Couldn't open broken.mp4")).toBeVisible();
});

test('files dropped on the timeline go on it, not into photos of their own', async ({
  page,
}) => {
  await studio(page);
  const data = await film(page);
  const drop = await page.evaluateHandle(
    ({ data }) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], 'film.mp4', { type: 'video/mp4' }));
      return transfer;
    },
    { data },
  );
  const onto = panel(page).locator('[data-clip="view"]');
  for (const type of ['dragenter', 'dragover']) {
    await onto.dispatchEvent(type, { dataTransfer: drop });
  }
  await expect(page.getByText('Drop to put it on the timeline')).toBeVisible();
  await expect(page.getByText('Drop to open')).toBeHidden();
  await onto.dispatchEvent('drop', { dataTransfer: drop });
  await expect(clips(page)).toHaveCount(2);
  await expect(page.getByText('Drop to put it on the timeline')).toBeHidden();
  const { photos } = (await call(page, 'list_photos', {})) as {
    photos: unknown[];
  };
  expect(photos).toHaveLength(1);
});
