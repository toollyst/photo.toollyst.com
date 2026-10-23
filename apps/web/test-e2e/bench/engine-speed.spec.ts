import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { test } from '@playwright/test';

/*
 * The engine's speed, layer by layer: every layer timed on a 24 MP made-up
 * photo in the render worker, as a run computes it. Not a test: the speed
 * budget's bench (docs/high-bit-pipeline.md §3), run by hand and kept in
 * docs/bench, so the GPU engine is measured the same way against it.
 *
 *   pnpm test:e2e:bench               writes docs/bench/engine-<BENCH_NAME>.json
 *   BENCH_ENGINE=gpu …                the GPU engine's layers (those it has)
 */

const WIDTH = 6000;
const HEIGHT = 4000;
const RUNS = 3;
const ENGINE = process.env.BENCH_ENGINE === 'gpu' ? 'gpu' : 'canvas';
const NAME =
  process.env.BENCH_NAME ?? (ENGINE === 'gpu' ? 'gpu-32bit' : 'canvas-8bit');

type Result = {
  kind: string;
  props?: Record<string, unknown>;
  ms?: number[];
  median?: number;
  passthrough?: boolean;
  error?: string;
};

/** The bench's part of the test client (`editor-ai`'s `installTestClient`). */
type Bench = {
  __photoE2E: {
    layerKinds(): string[];
    bench(
      kind: string,
      width: number,
      height: number,
      runs: number,
      engine: string,
    ): Promise<Result>;
  };
};

test('every layer on a 24 MP photo', async ({ page }) => {
  test.setTimeout(0);
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  const kinds = await page.evaluate(() =>
    (window as unknown as Bench).__photoE2E.layerKinds(),
  );
  const results: Result[] = [];
  for (const kind of kinds) {
    const result = await Promise.race([
      page.evaluate(
        ({ kind, width, height, runs, engine }) =>
          (window as unknown as Bench).__photoE2E
            .bench(kind, width, height, runs, engine)
            .catch((error: unknown) => ({ kind, error: String(error) })),
        { kind, width: WIDTH, height: HEIGHT, runs: RUNS, engine: ENGINE },
      ),
      page
        .waitForTimeout(120_000)
        .then(() => ({ kind, error: 'over 2 minutes' })),
    ]);
    const timed = result as Result;
    if (timed.ms) {
      const sorted = [...timed.ms].sort((a, b) => a - b);
      timed.median = Math.round(sorted[Math.floor(sorted.length / 2)]);
      timed.ms = timed.ms.map(Math.round);
    }
    // The GPU engine is timed on the layers it has so far.
    if (timed.error?.includes('no GPU renderer')) continue;
    results.push(timed);
    console.log(
      kind.padEnd(22),
      timed.error ??
        `${timed.median} ms${timed.passthrough ? ' (nothing to do)' : ''}`,
    );
    // A layer that timed out may still hold the worker: start afresh.
    if (timed.error === 'over 2 minutes') {
      await page.reload();
      await page.waitForFunction(() => '__photoE2E' in window);
    }
  }
  const browser = page.context().browser();
  writeFileSync(
    join(__dirname, `../../../../docs/bench/engine-${NAME}.json`),
    `${JSON.stringify(
      {
        engine: ENGINE,
        name: NAME,
        date: new Date().toISOString().slice(0, 10),
        browser: `${browser?.browserType().name()} ${browser?.version()}`,
        picture: `${WIDTH}×${HEIGHT}`,
        runs: RUNS,
        layers: results,
      },
      null,
      1,
    )}\n`,
  );
});
