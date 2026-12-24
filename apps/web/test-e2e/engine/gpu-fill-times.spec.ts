import { writeFileSync } from 'node:fs';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate } from './gpu-gates';

/*
 * A panorama's edges filled in two pieces, timed (E-23,
 * docs/build/items/E-23.md), only when asked: `FILL_TIMES` the shots'
 * size (`3880x2910` stitches to about 16 MP), into the file
 * `FILL_TIMES_OUT` names. A spec of its own, not a row of the
 * performance table: that table is judged by a second a row
 * (`pnpm bench:engine`).
 */
const { FILL_TIMES, FILL_TIMES_OUT, FILL_RUNS = '3' } = process.env;
if (FILL_TIMES) {
  test('a panorama’s edges filled in two pieces, timed', async ({ page }) => {
    test.setTimeout(0);
    await start(page);
    const [width, height] = FILL_TIMES.split('x').map(Number);
    const timed = await gate<{ timing: { median: number } }>(
      page,
      'panorama-fill-times',
      { width, height, runs: Number(FILL_RUNS) },
    );
    console.log(JSON.stringify(timed));
    if (FILL_TIMES_OUT) {
      writeFileSync(FILL_TIMES_OUT, `${JSON.stringify(timed, null, 1)}\n`);
    }
    expect(timed.timing.median).toBeGreaterThan(0);
  });
}
