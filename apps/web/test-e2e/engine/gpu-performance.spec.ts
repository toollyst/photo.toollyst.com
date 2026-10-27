import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, freemem, loadavg } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
  gate,
  LONG_RUNNING,
  type LongRunning,
  startWithModels,
} from './gpu-gates';

/*
 * G5's bench (docs/high-bit-pipeline.md §4, §5 P7 WP10): how long the
 * 8-bit engine (`canvas`) and the GPU engine (`gpu`) take, so the user
 * sets the speed budget from real numbers. It measures and judges
 * nothing: no budget is asserted (the budget is the user's, AGENTS.md);
 * a case fails only when it errs. The hooks are `bench-performance.ts`'s,
 * in the render worker; this prints a table and writes every number to
 * test-results/gpu-performance-<project>.json, a section at a time.
 *
 *   pnpm test:e2e:performance                the Mac's GPU (Metal)
 *   pnpm test:e2e:performance:swiftshader    software WebGPU (SwiftShader)
 *
 * It takes long, so it is its own project, only when asked (`PERF`).
 * What to measure, by environment:
 *   PERF_RUNS=3                       runs timed after one warm-up (one
 *                                     run where the warm-up took 4 s)
 *   PERF_ONLY=layers,chain,slider,export,gallery
 *   PERF_SIZES=24mp,12mp,preview      the layers' and the chain's sizes
 *   PERF_KINDS=exposure,blur          the layers (all by default)
 *   PERF_MEMORY=32                    GiB of memory the page is told, as
 *                                     the desktop app tells the machine's
 *                                     (unset: the browser's, at most 8, so
 *                                     the engine's budget is the web's)
 *
 * After each size's layers come the heavy settings (`HEAVY_SETTINGS`:
 * extrude's small blocks, sharpen removing a lens or motion blur, a
 * straighten with Fill, a stack of 16 …), a row each, named for what they
 * set, on the GPU engine only; with PERF_KINDS, only those of the kinds
 * named.
 *
 * The results record the machine as they start and as each section ends
 * (`machine`): the load,
 * the memory free and the swap in use, and whether it was quiet (load
 * under 20, 8 GB free); numbers taken on a busy machine are kept, but
 * said so.
 *
 * A long-running layer (`LONG_RUNNING`: denoise, the user's 2026-10-26
 * exception to G5's 1 s) is told as such: its gate is the preview within
 * the layer budget, and full size reporting its tiles and completing
 * (denoise-long.spec.ts), not its 24 MP time.
 */

type Timing = {
  median: number;
  min: number;
  max: number;
  mean: number;
  runs: number;
  ms: number[];
};
type Engine = 'canvas' | 'gpu';
type Plan = {
  kinds: string[];
  gpu: string[];
  gallery: string[];
  chain: string[];
  screenSide: number;
  heavy: {
    name: string;
    kind: string;
    given: Record<string, unknown>;
    again?: boolean;
    previewOnly?: boolean;
  }[];
};

const RUNS = Number(process.env.PERF_RUNS ?? 3);
const ONLY = (process.env.PERF_ONLY ?? '').split(',').filter(Boolean);
const KINDS = (process.env.PERF_KINDS ?? '').split(',').filter(Boolean);
const MEMORY = Number(process.env.PERF_MEMORY ?? 0);

/**
 * The sizes: a 24 MP photo (6000 × 4000), a 12 MP one, and the 24 MP
 * photo's preview (2048 px on the long side, its layers at that scale),
 * which a slider's live frames are computed on.
 */
const SIZES = {
  '24mp': { width: 6000, height: 4000, scale: 1 },
  '12mp': { width: 4240, height: 2832, scale: 1 },
  preview: { width: 2048, height: 1365, scale: 2048 / 6000 },
};
type SizeName = keyof typeof SIZES;
const sizes = (process.env.PERF_SIZES ?? Object.keys(SIZES).join(','))
  .split(',')
  .filter((name): name is SizeName => name in SIZES);

/** A case's time on the Mac's GPU, before the project's slowdown (SwiftShader). */
const CASE_MS = 180_000;

test.describe.configure({ mode: 'default' });

const wanted = (section: string) => !ONLY.length || ONLY.includes(section);

function resultsFile() {
  const { project } = test.info();
  mkdirSync(project.outputDir, { recursive: true });
  return join(project.outputDir, `gpu-performance-${project.name}.json`);
}

/** Bytes of a gigabyte. */
const GB = 1e9;

/**
 * The machine as the numbers are taken: its load (1 and 5 minutes), the
 * memory free to use (free, inactive and speculative pages: `vm_stat`)
 * and the swap in use (`vm.swapusage`) on a Mac, and whether that is
 * quiet enough to judge by.
 */
function machine() {
  const [load1, load5] = loadavg();
  let free = freemem();
  let swap: number | null = null;
  if (process.platform === 'darwin') {
    const stat = execFileSync('vm_stat', { encoding: 'utf8' });
    const page = Number(/page size of (\d+) bytes/.exec(stat)?.[1] ?? 4096);
    const pages = (name: string) =>
      Number(new RegExp(`Pages ${name}:\\s+(\\d+)`).exec(stat)?.[1] ?? 0);
    free = (pages('free') + pages('inactive') + pages('speculative')) * page;
    const usage = execFileSync('sysctl', ['-n', 'vm.swapusage'], {
      encoding: 'utf8',
    });
    swap = Number(/used = ([\d.]+)M/.exec(usage)?.[1] ?? 0) * 2 ** 20;
  }
  return {
    load: [Number(load1.toFixed(1)), Number(load5.toFixed(1))],
    cores: cpus().length,
    freeGB: Number((free / GB).toFixed(1)),
    swapGB: swap === null ? null : Number((swap / GB).toFixed(1)),
    quiet: load1 < 20 && free >= 8 * GB,
  };
}

type Machine = ReturnType<typeof machine>;

/** Writes a section into the results file, with what the numbers were taken on. */
async function keep(page: Page, section: string, value: unknown) {
  const file = resultsFile();
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!all.meta) {
    const browser = page.context().browser();
    all.meta = {
      date: new Date().toISOString(),
      project: test.info().project.name,
      browser: `${browser?.browserType().name()} ${browser?.version()}`,
      adapter: await gate(page, 'adapter').catch(String),
      runs: RUNS,
      memory: MEMORY ? `${MEMORY} GiB` : 'the browser’s',
      budget: '(사용자가 정함)',
      machine: machine(),
    };
  }
  all[section] = value;
  const now = machine();
  all.machine = { ...all.machine, [section]: now };
  if (!now.quiet) {
    console.log(
      `${section}: taken on a busy machine (load ${now.load[0]}, ${now.freeGB} GB free, swap ${now.swapGB} GB)`,
    );
  }
  writeFileSync(file, `${JSON.stringify(all, null, 1)}\n`);
}

/**
 * Runs a bench hook, giving its error rather than throwing; one that
 * runs over its time may still hold the worker, so the page starts
 * afresh.
 */
async function measure<T>(
  page: Page,
  name: string,
  input: unknown,
): Promise<T | { error: string }> {
  const slowdown = Number(test.info().project.metadata?.gpuSlowdown ?? 1);
  const ms = CASE_MS * slowdown;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    gate<T>(page, name, input).catch((error: unknown) => ({
      error: error instanceof Error ? error.message : String(error),
    })),
    new Promise<{ error: string; over: true }>((resolve) => {
      timer = setTimeout(
        () => resolve({ error: `over ${ms / 1000} s`, over: true }),
        ms,
      );
    }),
  ]);
  clearTimeout(timer);
  if (result && typeof result === 'object' && 'over' in result) {
    await startWithModels(page);
  }
  return result;
}

const isError = (value: unknown): value is { error: string } =>
  !!value && typeof value === 'object' && 'error' in value;

const ms = (timing: Timing | undefined) =>
  timing ? `${timing.median}`.padStart(8) : '       –';
const ratio = (canvas?: Timing, gpu?: Timing) =>
  canvas && gpu && gpu.median > 0
    ? `${(canvas.median / gpu.median).toFixed(1)}×`.padStart(8)
    : '';
const heading = (words: string) => console.log(`\n${words}`);

/** Each error, softly: every number is still written. */
function noErrors(errors: Record<string, string>) {
  for (const [name, error] of Object.entries(errors)) {
    expect.soft(error, name).toBeUndefined();
  }
}

const planOf = (page: Page) => gate<Plan>(page, 'performance-plan');

test.beforeEach(async ({ page }) => {
  test.setTimeout(0);
  if (MEMORY) {
    await page.addInitScript((gib) => {
      Object.defineProperty(Navigator.prototype, 'deviceMemory', {
        get: () => gib,
      });
    }, MEMORY);
  }
  await startWithModels(page);
});

test('each layer on both engines (G5)', async ({ page }) => {
  test.skip(!wanted('layers'), 'PERF_ONLY leaves it out');
  const plan = await planOf(page);
  const kinds = KINDS.length ? KINDS : plan.kinds;
  type Row = { timing?: Timing; passthrough?: boolean; error?: string };
  /** A heavy row's machine as it starts and ends. */
  type Machined = { machine?: { before: Machine; after: Machine } };
  const out: Record<
    string,
    Record<string, (Partial<Record<Engine, Row>> & Machined) | LongRunning>
  > = {};
  const errors: Record<string, string> = {};
  // A size at a time: the bench's pictures are kept a few sizes at a time.
  for (const size of sizes) {
    heading(
      `layers at ${size} (ms, median of ${RUNS})   8-bit     GPU   8-bit/GPU`,
    );
    for (const kind of kinds) {
      const row: Partial<Record<Engine, Row>> = {};
      const engines: Engine[] = plan.gpu.includes(kind)
        ? ['canvas', 'gpu']
        : ['canvas'];
      for (const engine of engines) {
        const result = await measure<{ timing: Timing; passthrough: boolean }>(
          page,
          'performance-layer',
          { kind, engine, runs: RUNS, ...SIZES[size] },
        );
        row[engine] = result;
        if (isError(result)) errors[`${kind} ${size} ${engine}`] = result.error;
      }
      const long = LONG_RUNNING[kind];
      out[kind] = {
        ...out[kind],
        [size]: row,
        ...(long ? { longRunning: long } : {}),
      };
      const quickest = Math.min(
        ...[row.canvas, row.gpu].map(
          (each) => each?.timing?.median ?? Number.POSITIVE_INFINITY,
        ),
      );
      const flags = [
        ...[row.canvas, row.gpu].map(
          (each) => each?.error ?? (each?.passthrough ? 'nothing to do' : ''),
        ),
        long &&
          (size === 'preview'
            ? `long-running: preview ${quickest <= long.previewMs ? 'within' : 'OVER'} ${long.previewMs} ms`
            : 'long-running (G5 exception): full size reports progress'),
      ]
        .filter(Boolean)
        .join('; ');
      console.log(
        `${kind.padEnd(24)}${ms(row.canvas?.timing)}${ms(row.gpu?.timing)}${ratio(row.canvas?.timing, row.gpu?.timing)}  ${flags}`,
      );
      // Each kind as it is done: a run cut short keeps what it measured.
      await keep(page, 'layers', out);
    }
    for (const { name, kind, given, again, previewOnly } of plan.heavy) {
      if (KINDS.length && !KINDS.includes(kind)) continue;
      if (previewOnly && size !== 'preview') continue;
      const row: Partial<Record<Engine, Row>> = {};
      // The GPU engine's time is what G5 holds; the 8-bit one's at these
      // settings (a stack of 16 takes minutes) is left out.
      const engines: Engine[] = plan.gpu.includes(kind) ? ['gpu'] : ['canvas'];
      // The machine as the row starts and ends: its load, cores and memory.
      const before = machine();
      for (const engine of engines) {
        const result = await measure<{ timing: Timing; passthrough: boolean }>(
          page,
          'performance-layer',
          { kind, engine, runs: RUNS, given, again, ...SIZES[size] },
        );
        row[engine] = result;
        if (isError(result)) errors[`${name} ${size} ${engine}`] = result.error;
      }
      const after = machine();
      out[`heavy: ${name}`] = {
        ...out[`heavy: ${name}`],
        [size]: { ...row, machine: { before, after } },
      };
      const flags = [row.canvas, row.gpu]
        .map(
          (each) => each?.error ?? (each?.passthrough ? 'nothing to do' : ''),
        )
        .filter(Boolean)
        .join('; ');
      const said = (m: typeof before) =>
        `load ${m.load[0]}, ${m.freeGB} GB free`;
      console.log(
        `${`  ${name}`.padEnd(24)}${ms(row.canvas?.timing)}${ms(row.gpu?.timing)}${ratio(row.canvas?.timing, row.gpu?.timing)}  ${flags}${flags ? '; ' : ''}${said(before)} → ${said(after)}, ${before.cores} cores`,
      );
      await keep(page, 'layers', out);
    }
  }
  noErrors(errors);
});

test('the typical chain end to end, and its GPU memory (G5)', async ({
  page,
}) => {
  test.skip(!wanted('chain'), 'PERF_ONLY leaves it out');
  const plan = await planOf(page);
  heading(`chain: ${plan.chain.join(' → ')}`);
  heading('size        8-bit     GPU   8-bit/GPU   GPU upload');
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const size of sizes) {
    const row: Record<string, unknown> = {};
    for (const engine of ['canvas', 'gpu'] as const) {
      const result = await measure<{
        timing: Timing;
        upload?: Timing;
        memory?: Record<string, number>;
      }>(page, 'performance-chain', {
        engine,
        runs: RUNS,
        memory: engine === 'gpu' && size === '24mp',
        ...SIZES[size],
      });
      row[engine] = result;
      if (isError(result)) errors[`chain ${size} ${engine}`] = result.error;
    }
    out[size] = row;
    const canvas = row.canvas as { timing?: Timing };
    const gpu = row.gpu as {
      timing?: Timing;
      upload?: Timing;
      memory?: Record<string, number>;
    };
    console.log(
      `${size.padEnd(10)}${ms(canvas.timing)}${ms(gpu.timing)}${ratio(canvas.timing, gpu.timing)}${ms(gpu.upload)}`,
    );
    if (gpu.memory) {
      const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
      console.log(
        `  GPU memory at ${size}: peak textures ${mb(gpu.memory.peakTextureBytes)} (${gpu.memory.texturesMade} made), peak buffers ${mb(gpu.memory.peakBufferBytes)}, pool after ${mb(gpu.memory.pooledBytes)}`,
      );
    }
  }
  await keep(page, 'chain', { layers: plan.chain, sizes: out });
  noErrors(errors);
});

test('a slider dragged: live frames on the preview, then full size (G5)', async ({
  page,
}) => {
  test.skip(!wanted('slider'), 'PERF_ONLY leaves it out');
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  heading('slider on the 24 MP photo (ms)          8-bit     GPU   8-bit/GPU');
  type Slider = {
    dragged: { bottom: string; top: string };
    live: { bottom: Timing; top: Timing };
    settle: { bottom: Timing; top: Timing };
    breakdown?: {
      parts: { steps: number; thumbnails: number; frame: number };
      each: { kind: string; ms: number }[];
    };
  };
  const results: Partial<Record<Engine, Slider | { error: string }>> = {};
  for (const engine of ['canvas', 'gpu'] as const) {
    const result = await measure<Slider>(page, 'performance-slider', {
      engine,
      runs: RUNS,
      width: SIZES['24mp'].width,
      height: SIZES['24mp'].height,
    });
    results[engine] = result;
    out[engine] = result;
    if (isError(result)) errors[`slider ${engine}`] = result.error;
  }
  const canvas = isError(results.canvas) ? undefined : results.canvas;
  const gpu = isError(results.gpu) ? undefined : results.gpu;
  const dragged = canvas?.dragged ?? gpu?.dragged;
  for (const phase of ['live', 'settle'] as const) {
    for (const at of ['bottom', 'top'] as const) {
      const words = `${phase === 'live' ? 'live, preview' : 'settle, full'}: ${dragged?.[at] ?? at} (${at})`;
      console.log(
        `${words.padEnd(38)}${ms(canvas?.[phase][at])}${ms(gpu?.[phase][at])}${ratio(canvas?.[phase][at], gpu?.[phase][at])}`,
      );
    }
  }
  // Where the GPU's settle at the bottom goes: one more settle part by
  // part, then each step on its own on the one under it.
  if (gpu?.breakdown) {
    const { parts, each } = gpu.breakdown;
    console.log(
      `  GPU settle (bottom), one run: steps ${parts.steps} ms, then thumbnails ${parts.thumbnails} ms, then frame ${parts.frame} ms`,
    );
    console.log(
      `  each step on its own: ${each.map(({ kind, ms: took }) => `${kind} ${took}`).join(', ')} (ms)`,
    );
  }
  await keep(page, 'slider', out);
  noErrors(errors);
});

test('a 24 MP export: 8-bit JPEG and 16-bit TIFF (G5)', async ({ page }) => {
  test.skip(!wanted('export'), 'PERF_ONLY leaves it out');
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  type Files = Record<string, { timing: Timing; bytes: number; note?: string }>;
  for (const engine of ['canvas', 'gpu'] as const) {
    const result = await measure<Files>(page, 'performance-export', {
      engine,
      runs: RUNS,
      width: SIZES['24mp'].width,
      height: SIZES['24mp'].height,
    });
    out[engine] = result;
    if (isError(result)) errors[`export ${engine}`] = result.error;
  }
  heading('export at 24 MP (ms)     8-bit     GPU   8-bit/GPU');
  for (const file of ['jpeg', 'tiff16']) {
    const pick = (engine: Engine) => {
      const result = out[engine];
      return isError(result) ? undefined : (result as Files)[file];
    };
    const notes = (['canvas', 'gpu'] as const)
      .map((engine) => pick(engine)?.note && `${engine}: ${pick(engine)?.note}`)
      .filter(Boolean)
      .join('; ');
    console.log(
      `${file.padEnd(22)}${ms(pick('canvas')?.timing)}${ms(pick('gpu')?.timing)}${ratio(pick('canvas')?.timing, pick('gpu')?.timing)}  ${notes}`,
    );
  }
  await keep(page, 'export', out);
  noErrors(errors);
});

test("the Filter Gallery's CPU float bridge against the 8-bit path, 24 MP (G5)", async ({
  page,
}) => {
  test.skip(!wanted('gallery'), 'PERF_ONLY leaves it out');
  const plan = await planOf(page);
  type Row = { timing?: Timing; error?: string };
  const out: Record<string, Partial<Record<Engine, Row>>> = {};
  const errors: Record<string, string> = {};
  heading(
    `gallery at 24 MP (ms, median of ${RUNS})   8-bit     GPU   8-bit/GPU`,
  );
  for (const effect of plan.gallery) {
    const row: Partial<Record<Engine, Row>> = {};
    for (const engine of ['canvas', 'gpu'] as const) {
      const result = await measure<{ timing: Timing }>(
        page,
        'performance-layer',
        {
          kind: 'gallery',
          given: { effect },
          engine,
          runs: RUNS,
          ...SIZES['24mp'],
        },
      );
      row[engine] = result;
      if (isError(result)) errors[`gallery ${effect} ${engine}`] = result.error;
    }
    out[effect] = row;
    console.log(
      `${effect.padEnd(30)}${ms(row.canvas?.timing)}${ms(row.gpu?.timing)}${ratio(row.canvas?.timing, row.gpu?.timing)}  ${[row.canvas?.error, row.gpu?.error].filter(Boolean).join('; ')}`,
    );
    await keep(page, 'gallery', out);
  }
  noErrors(errors);
});
