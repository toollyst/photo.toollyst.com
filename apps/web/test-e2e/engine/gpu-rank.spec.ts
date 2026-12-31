import { readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate, gpuTimeout } from './gpu-gates';

/*
 * The rank filter (`render/gpu/math/rank.ts`: Median, Dust & Scratches, the
 * Filter Gallery's Paper cutout) gives each pixel the very step its
 * window's values put in order give, on every picture and reach it is
 * asked for: the render worker works both out (`bench-rank.ts`). Each
 * result's floats are hashed and told, so a build is held to another on
 * the same machine, bit for bit.
 *
 * It is timed only when asked: `RANK_TIMES` a JSON file of the cases, each
 * with a name and what `rank-time` takes, `first` for the first run of a
 * browser just opened. The times go into the file `RANK_TIMES_OUT` names.
 */

type Case = {
  picture: string;
  width: number;
  height: number;
  radius: number;
  rank?: number;
  /** Otherwise than the engine does (`RankHow`); with it, each go's cells are told. */
  by?: { bytes?: number; far?: boolean; abreast?: 2 | 4 };
};
type Checked = { apart: number; alpha: number; hash: string; goes: number[] };

/** The reaches: the sliders' defaults and ends, the bench's, and what 12 and 40 px are on a 24 MP photo's preview. */
const REACHES = [2, 3, 5, 12, 15, 40, 12 * (2048 / 6000), 40 * (2048 / 6000)];

/** Holds each case to the CPU's order of its windows; the results' hashes, told. The cells each took, over all its goes. */
async function hold(page: Page, cases: Case[]) {
  gpuTimeout(120_000);
  await start(page);
  const hashes: string[] = [];
  const cells: number[] = [];
  for (const each of cases) {
    const { picture, width, height, radius, rank } = each;
    const name = `${picture} ${width}×${height}, ${radius.toFixed(1)} px${rank ? `, rank ${rank}` : ''}`;
    const { apart, alpha, hash, goes } = await gate<Checked>(
      page,
      'rank-check',
      each,
    );
    expect.soft({ apart, alpha }, name).toEqual({ apart: 0, alpha: 0 });
    hashes.push(`${name}: ${hash}`);
    cells.push((goes ?? []).reduce((sum, each) => sum + each, 0));
  }
  console.log(`rank hashes ${JSON.stringify(hashes)}`);
  return cells;
}

for (const picture of ['photo', 'checks', 'salt', 'past', 'bright', 'clear']) {
  test(`each pixel’s rank is its window’s, on ${picture}`, async ({ page }) => {
    await hold(
      page,
      REACHES.map((radius) => ({ picture, width: 300, height: 200, radius })),
    );
  });
}

test('each pixel’s rank is its window’s, on pictures smaller than it and wider than one', async ({
  page,
}) => {
  const sizes = [
    [1, 1],
    [1, 200],
    [200, 1],
    [40, 30],
    [1100, 60],
  ];
  await hold(
    page,
    sizes.flatMap(([width, height]) =>
      [2, 5, 40].map((radius) => ({ picture: 'photo', width, height, radius })),
    ),
  );
});

test('any rank between the least and the greatest, as the median', async ({
  page,
}) => {
  await hold(
    page,
    [2, 5].flatMap((radius) =>
      [0.1, 0.9].map((rank) => ({
        picture: 'photo',
        width: 300,
        height: 200,
        radius,
        rank,
      })),
    ),
  );
});

// Half a step up from an even one, the darkest there is: once left black.
test('the darkest value of a picture, wherever between two steps it lies', async ({
  page,
}) => {
  await hold(
    page,
    ['flat 3/32', 'flat 7/32', 'flat -1/32', 'half 3/32'].flatMap((picture) =>
      [2, 5, 40].map((radius) => ({ picture, width: 90, height: 60, radius })),
    ),
  );
});

test('values past the farthest step there is', async ({ page }) => {
  await hold(
    page,
    ['flat million', 'million'].flatMap((picture) =>
      [2, 3, 12, 40].map((radius) => ({
        picture,
        width: 150,
        height: 100,
        radius,
      })),
    ),
  );
});

test('a picture larger than the band its floats are kept in', async ({
  page,
}) => {
  // Bands of 80 rows at 3 px, 64 at 12 and 8 at 40, fewer in the second go,
  // whose keys take more bits.
  const by = { bytes: 210_000 };
  await hold(
    page,
    ['photo', 'tiles'].flatMap((picture) =>
      [3, 12, 40].map((radius) => ({
        picture,
        width: 300,
        height: 200,
        radius,
        by,
      })),
    ),
  );
});

// The far radii's way gives what the near ones' does.
test('a tile’s pixels sharing the work, at the radii they do without it', async ({
  page,
}) => {
  await hold(
    page,
    ['photo', 'salt', 'sky'].flatMap((picture) =>
      [3, 5, 15].map((radius) => ({
        picture,
        width: 300,
        height: 200,
        radius,
        by: { far: true },
      })),
    ),
  );
});

// The software adapter takes four where a GPU takes two.
test('however many pixels a thread takes', async ({ page }) => {
  await hold(
    page,
    [2, 4].flatMap((abreast) =>
      [4, 7, 10, 12, 14].map((radius) => ({
        picture: 'photo',
        // Odd, so a thread's last pixels are past the side.
        width: 301,
        height: 200,
        radius,
        by: { abreast: abreast as 2 | 4 },
      })),
    ),
  );
});

/** Cells gone over, in an ordinary photo's: at the most, for each bright picture. */
const BRIGHT = { one: 1, tiles: 2.5, sky: 3 };

for (const [picture, most] of Object.entries(BRIGHT)) {
  test(`bright places have few cells gone over again: ${picture}`, async ({
    page,
  }) => {
    const cells = await hold(
      page,
      ['photo', picture].flatMap((picture) =>
        [12, 40].map((radius) => ({
          picture,
          width: 512,
          height: 512,
          radius,
          by: {},
        })),
      ),
    );
    const times = [cells[2] / cells[0], cells[3] / cells[1]];
    console.log(`rank cells ${picture}: ${times.map((x) => x.toFixed(2))}`);
    expect(Math.max(...times)).toBeLessThanOrEqual(most);
  });
}

const { RANK_TIMES, RANK_TIMES_OUT } = process.env;
if (RANK_TIMES) {
  type Timed = Case & { name: string; first?: boolean };
  test('the filter timed', async ({ page, playwright }) => {
    test.setTimeout(0);
    await start(page);
    const timed: Record<string, unknown> = {};
    for (const each of JSON.parse(readFileSync(RANK_TIMES, 'utf8'))) {
      const { name, first, ...given } = each as Timed;
      const time = (on: Page, how = {}) =>
        gate(on, 'rank-time', { ...given, ...how }).catch(String);
      if (first) {
        const fresh = await playwright.chromium.launch();
        const own = await fresh.newPage();
        await start(own);
        timed[name] = await time(own, { runs: 1, warmups: 0, submits: false });
        await fresh.close();
      } else {
        timed[name] = await time(page);
      }
      console.log(`${name}: ${JSON.stringify(timed[name])}`);
      if (RANK_TIMES_OUT) {
        writeFileSync(RANK_TIMES_OUT, `${JSON.stringify(timed, null, 1)}\n`);
      }
    }
  });
}
