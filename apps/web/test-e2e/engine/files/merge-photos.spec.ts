import type { Page } from '@playwright/test';
import { expect, onSoftwareAdapter, test } from '../../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  exported,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Merging shots of one scene (Photoshop's Statistics, Auto-Blend, Merge to
 * HDR): a median clears what moves between shots, lighten keeps every
 * light, and exposure fusion takes the well exposed parts of a bracket.
 * The merge follows the other shots when they change.
 */

// The shots past the budget go to the scratch, gigabytes of them.
test.use({ diskProfile: true });

const GROUND = '#606060';

/** A grey shot with a red passer-by at `x`. */
async function shot(page: Parameters<typeof start>[0], x: number) {
  const photo = await newCanvas(page, 300, 200, GROUND, `Shot ${x}`);
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#ff0000', placement: box(x, 0.4, 0.15, 0.2) },
    null,
    photo,
  );
  return photo;
}

test('a median clears what moves between shots, lighten keeps all of it', async ({
  page,
}) => {
  await start(page);
  const others = [await shot(page, 0.4), await shot(page, 0.7)];
  const photo = await shot(page, 0.1);
  const at: [number, number][] = [
    [0.17, 0.5],
    [0.47, 0.5],
    [0.77, 0.5],
  ];
  const before = await colorsAt(page, at, photo);
  expect(before[0][0]).toBeGreaterThan(200);

  const stepId = (
    await addLayer(
      page,
      'layer:stack',
      { photos: others, mode: 'median', align: false },
      null,
      photo,
    )
  ).stepId as string;
  // Each spot is red in one shot of three: the ground wins everywhere.
  for (const rgb of await colorsAt(page, at, photo)) {
    expect(rgb[0]).toBeLessThan(0x70);
    expect(Math.abs(rgb[0] - rgb[1])).toBeLessThanOrEqual(3);
  }

  await setValues(page, stepId, { mode: 'lighten' }, null, photo);
  for (const rgb of await colorsAt(page, at, photo)) {
    expect(rgb[0]).toBeGreaterThan(200);
    expect(rgb[1]).toBeLessThan(0x70);
  }

  // Another shot moves its passer-by off the middle spot: lighten follows.
  await addLayer(page, 'layer:fill', { color: GROUND }, null, others[0]);
  const [, middle] = await colorsAt(page, at, photo);
  expect(middle[0]).toBeLessThan(0x70);
});

test('exposure fusion takes a bracket to the well exposed middle', async ({
  page,
}) => {
  await start(page);
  const bright = await newCanvas(page, 300, 200, '#f0f0f0', 'Bright');
  const dark = await newCanvas(page, 300, 200, '#101010', 'Dark');
  await addLayer(
    page,
    'layer:stack',
    { photos: [bright], mode: 'hdr', align: true },
    null,
    dark,
  );
  const [fused] = await colorsAt(page, [[0.5, 0.5]], dark);
  expect(fused[0]).toBeGreaterThan(0x30);
  expect(fused[0]).toBeLessThan(0xd0);
});

test('a median of eighty shots, some of another size, still clears what moves', async ({
  page,
}) => {
  await start(page);
  const passing = await shot(page, 0.4);
  // Another size: sized to this photo when it is merged.
  const empty = await newCanvas(page, 150, 100, GROUND, 'Empty');
  const photo = await shot(page, 0.1);
  const at: [number, number][] = [
    [0.17, 0.5],
    [0.47, 0.5],
  ];
  // Past the shots a pixel sorts on its own: the median selected by bits.
  const stepId = (
    await addLayer(
      page,
      'layer:stack',
      {
        photos: [
          ...Array.from({ length: 40 }, () => passing),
          ...Array.from({ length: 40 }, () => empty),
        ],
        mode: 'median',
        align: false,
      },
      null,
      photo,
    )
  ).stepId as string;
  // Red in 1 and 40 shots of 81: the ground wins.
  for (const rgb of await colorsAt(page, at, photo)) {
    expect(rgb[0]).toBeLessThan(0x70);
    expect(Math.abs(rgb[0] - rgb[1])).toBeLessThanOrEqual(3);
  }
  // One at a time onto the stack: every light kept.
  await setValues(page, stepId, { mode: 'lighten' }, null, photo);
  for (const rgb of await colorsAt(page, at, photo)) {
    expect(rgb[0]).toBeGreaterThan(200);
    expect(rgb[1]).toBeLessThan(0x70);
  }
});

/** The shots merged past the budget: 24 MB each in floats. */
const ON_GPU = { width: 1400, height: 1050 };

/**
 * Where there is no GPU the processor merges them for a minute and a
 * half: half the pixels, and half the memory with them (`memoryFor`), so
 * they are as far past the budget.
 */
const ON_SOFTWARE = { width: 1000, height: 735 };

type Size = typeof ON_GPU;

/** The memory of a device they don't fit, in GB: 128 MB for the full size, a budget of 94 MB. */
const memoryFor = ({ width, height }: Size) =>
  (0.125 * width * height) / (ON_GPU.width * ON_GPU.height);

/** How many merges the engine made a band at a time so far. */
const bandedMerges = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __photoE2E: { bandedMerges(): Promise<number> } }
    ).__photoE2E.bandedMerges(),
  );

/**
 * Seven shots, a passer-by moving across them, merged onto the last by
 * `modes` in turn: each result as a 16-bit PNG, and whether each was made
 * a band at a time.
 */
async function mergedMany(page: Page, modes: string[], size: Size) {
  await start(page);
  const shots: string[] = [];
  for (let k = 0; k < 7; k++) {
    const photo = await newCanvas(
      page,
      size.width,
      size.height,
      GROUND,
      `Big ${k}`,
    );
    await addLayer(
      page,
      'layer:shape',
      {
        shape: 'rect',
        fill: k % 2 ? '#ff2000' : '#20a0ff',
        placement: box(0.05 + k * 0.12, 0.2 + k * 0.05, 0.15, 0.3),
      },
      null,
      photo,
    );
    shots.push(photo);
  }
  const photo = shots.pop() as string;
  const { stepId } = await addLayer(
    page,
    'layer:stack',
    { photos: shots, mode: modes[0], align: false },
    null,
    photo,
  );
  const out: Buffer[] = [];
  const banded: boolean[] = [];
  for (const mode of modes) {
    const before = await bandedMerges(page);
    await setValues(page, stepId as string, { mode }, null, photo);
    out.push((await exported(page, { photoId: photo, bits: 16 })).bytes);
    banded.push((await bandedMerges(page)) > before);
  }
  return { out, banded };
}

test('past the memory budget a merge reads its shots a band at a time off the scratch, the same pixels', async ({
  page,
}) => {
  test.slow();
  const modes = ['median', 'mean', 'hdr'];
  // A budget of 94 MB, seven shots of 24 MB: the shots the merge reads go
  // to the disk's scratch, and the merge, past the budget too, reads a
  // band of their rows at a time from there.
  await start(page);
  const size = (await onSoftwareAdapter(page)) ? ON_SOFTWARE : ON_GPU;
  await page.addInitScript((memory) => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      get: () => memory,
    });
  }, memoryFor(size));
  const tight = await mergedMany(page, modes, size);
  expect(tight.banded).toEqual(modes.map(() => true));
  // The same in memory, on a page with room for all of it.
  const roomy = await page.context().newPage();
  try {
    const whole = await mergedMany(roomy, modes, size);
    expect(whole.banded).toEqual(modes.map(() => false));
    for (const [k, mode] of modes.entries()) {
      expect(tight.out[k].equals(whole.out[k]), mode).toBe(true);
    }
  } finally {
    await roomy.close();
  }
});
