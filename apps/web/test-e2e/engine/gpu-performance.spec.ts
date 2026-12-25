import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, freemem, loadavg, release, totalmem } from 'node:os';
import { join } from 'node:path';
import {
  type BenchResults,
  type BenchRow,
  compared,
  judge,
  type MachineState,
  noisyRows,
  report,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { expect, photo, stubDenoiseModel, test, ui } from '../fixtures';
import { addLayer, call, openImage, start } from './agent';
import {
  EVERY_MODEL,
  gate,
  LONG_RUNNING,
  type LongRunning,
  startWithModels,
} from './gpu-gates';

/** The bench's page: its models answer at once, so a model layer's time is our part of it. */
const startBench = (page: Page) =>
  startWithModels(page, { instant: true, items: EVERY_MODEL });

/*
 * G5's bench (docs/high-bit-pipeline.md §4, §5 P7 WP10): how long the
 * 8-bit engine (`canvas`) and the GPU engine (`gpu`) take. It asserts no
 * budget (a case fails only when it errs); what the numbers say is judged
 * at the end from the results file alone (`performance-judge.ts`: each row
 * of the GPU engine within its budget, over it, failed, or not judged and
 * why), printed and written beside it. The hooks are
 * `bench-performance.ts`'s, in the render worker. Every number goes to
 * test-results/gpu-performance-<project>.json, a row at a time, so a run
 * cut short keeps what it measured.
 *
 *   pnpm bench:engine                        G5's answer: the GPU engine
 *                                            alone, the whole table three
 *                                            times, judged
 *                                            (scripts/bench-engine.sh), on
 *                                            a Mac left alone meanwhile
 *   pnpm test:e2e:performance                the Mac's GPU (Metal)
 *   pnpm test:e2e:performance:swiftshader    software WebGPU (SwiftShader)
 *
 * It takes long, so it is its own project, only when asked (`PERF`).
 * What to measure, by environment:
 *   PERF_ENGINES=gpu                  the engines (both by default)
 *   PERF_PASSES=3                     times over the whole table (1)
 *   PERF_ROWS='blur; stack × 80 median'
 *                                     only these rows, by name, `;` between
 *                                     (a layer's kind, a heavy setting,
 *                                     `gallery <effect>`, chain, slider,
 *                                     export, denoise our part, screen
 *                                     drag, screen denoise); a name there
 *                                     is no row of fails
 *   PERF_SKIP='stack × 80 median'     every row but these, the same way
 *   PERF_RUNS=3                       runs timed after one warm-up (one
 *                                     run where the warm-up took 4 s)
 *   PERF_ONLY=layers,gallery,chain,slider,export,denoise,screen,passes,asks
 *                                     (screen, passes and asks only when
 *                                     named; asks: how long each row's
 *                                     longest submit holds the GPU, its
 *                                     runs one after another and each
 *                                     after 4 s of rest, and how much it
 *                                     reads back, PERF_ROWS alone)
 *   PERF_SIZES=24mp,12mp,preview      the layers' and the chain's sizes
 *                                     (small, small-preview: a look that
 *                                     it runs, at a photo's scale and at a
 *                                     24 MP photo's preview's)
 *   PERF_KINDS=exposure,blur          the layers (all by default)
 *   PERF_MEMORY=32                    GiB of memory the page is told, as
 *                                     the desktop app tells the machine's
 *                                     (unset: the browser's, so the
 *                                     engine's budget is the web's)
 *   PERF_FILE=path                    the results file
 *   PERF_ROUND=1                      adds to that file rather than
 *                                     starting it anew: rows too noisy to
 *                                     judge by, taken again (their names
 *                                     are left beside it, `.again`)
 *   PERF_JUDGE=path                   judges a file measured before and
 *                                     measures nothing
 *   PERF_COMPARE=a1,b1,a2,b2          compares files measured by turns
 *
 * After each size's layers come the heavy settings (`HEAVY_SETTINGS`:
 * extrude's small blocks, sharpen removing a lens or motion blur, a
 * straighten with Fill, a stack of 16 …), a row each, named for what they
 * set, on the GPU engine only; with PERF_KINDS, only those of the kinds
 * named.
 *
 * Each row keeps the machine as it started and ended (`machineState`): the
 * load, the memory free and the swap in use; a row taken on a busy machine
 * is kept, and never judged within its budget.
 *
 * A row whose result is its input, pixel for pixel, had nothing to do: its
 * time says nothing (`passthrough` in the file, not judged in the table).
 * Before a table is asked of anyone, every row is looked at small, where
 * the file is what to read:
 *
 *   PERF=1 PERF_ENGINES=gpu PERF_RUNS=1 PERF_ONLY=layers,gallery,denoise
 *   PERF_SIZES=small,small-preview
 *
 * leaves `passthrough` on the kinds of `NOTHING_TO_DO` alone.
 *
 * A long-running layer (`LONG_RUNNING`: denoise and the AI upscale, the
 * user's exceptions to G5's 1 s) is told as such: its gate is the preview
 * within the layer budget, not its 24 MP time. Denoise's is measured with
 * a model that answers at once (`denoise our part`): the time is ours
 * alone. `screen` is what a person waits, told and not judged: a drag to
 * the frame on the screen, and the real denoise model (downloaded: about
 * 91 MB, and ONNX Runtime) to its preview.
 */

// The models' files are about 590 MB.
test.use({ diskProfile: true });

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
    work?: string;
  }[];
};

const RUNS = Number(process.env.PERF_RUNS ?? 3);
const PASSES = Number(process.env.PERF_PASSES ?? 1);
const ROUND = Number(process.env.PERF_ROUND ?? 0);
const ENGINES = (process.env.PERF_ENGINES ?? 'canvas,gpu')
  .split(',')
  .filter((name): name is Engine => name === 'canvas' || name === 'gpu');
/** Names with `;` between. */
const namesIn = (given: string | undefined) =>
  (given ?? '')
    .split(';')
    .map((name) => name.trim())
    .filter(Boolean);
const ROWS = namesIn(process.env.PERF_ROWS);
const SKIPPED = namesIn(process.env.PERF_SKIP);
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
  // Large enough that every row has work there: the least radius, 0.2 % of
  // the shorter side (`blur lens 8 px`), is a pixel.
  small: { width: 768, height: 512, scale: 1 },
  'small-preview': { width: 768, height: 512, scale: 2048 / 6000 },
};
type SizeName = keyof typeof SIZES;

/**
 * How much of a panorama of the bench's turned camera (`turnedShot`) is
 * clear, set before its rows were first timed (docs/build/items/E-17.md):
 * its rows warp and fill that much.
 */
const TURNED_EMPTY: Partial<Record<SizeName, number>> = {
  '24mp': 0.0796,
  preview: 0.0795,
};
const sizes = (process.env.PERF_SIZES ?? '24mp,12mp,preview')
  .split(',')
  .filter((name): name is SizeName => name in SIZES);
/** The sizes of a section that has one of its own: that, or the small ones asked for. */
const sizesOr = (own: SizeName): SizeName[] => {
  const small = sizes.filter((name) => name.startsWith('small'));
  return small.length ? small : [own];
};

/** A case's time on the Mac's GPU, before the project's slowdown (SwiftShader). */
const CASE_MS = 180_000;

test.describe.configure({ mode: 'default' });

/** Sections only measured when named: a look inside, and what needs the real model. */
const ASKED = ['screen', 'passes', 'asks'];
const measuring = !process.env.PERF_JUDGE && !process.env.PERF_COMPARE;
const wanted = (section: string) =>
  measuring &&
  (ONLY.length ? ONLY.includes(section) : !ASKED.includes(section));
/** Whether the row is asked for (`PERF_ROWS`, `PERF_SKIP`). */
const asked = (row: string) =>
  (!ROWS.length || ROWS.includes(row)) && !SKIPPED.includes(row);

/** The rows there are, by name. */
const rowsOf = (plan: Plan) => [
  ...plan.kinds,
  ...plan.heavy.map(({ name }) => name),
  ...plan.gallery.map((effect) => `gallery ${effect}`),
  'chain',
  'slider',
  'export',
  'denoise our part',
  'screen drag',
  'screen denoise',
];

function resultsFile() {
  if (process.env.PERF_FILE) return process.env.PERF_FILE;
  const { project } = test.info();
  mkdirSync(project.outputDir, { recursive: true });
  return join(project.outputDir, `gpu-performance-${project.name}.json`);
}

/** Bytes of a gigabyte. */
const GB = 1e9;

/** What a command prints; empty where there is none. */
function said(command: string, ...args: string[]) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

const onMac = process.platform === 'darwin';

/**
 * The machine as the numbers are taken: its load, the memory free to use
 * (free, inactive and speculative pages: `vm_stat`) and the swap in use
 * (`vm.swapusage`) on a Mac.
 */
function machineState(): MachineState {
  const load = Number(loadavg()[0].toFixed(1));
  if (!onMac) {
    return {
      load,
      freeGB: Number((freemem() / GB).toFixed(1)),
      swapMB: null,
    };
  }
  const stat = said('vm_stat');
  const page = Number(/page size of (\d+) bytes/.exec(stat)?.[1] ?? 4096);
  const pages = (name: string) =>
    Number(new RegExp(`Pages ${name}:\\s+(\\d+)`).exec(stat)?.[1] ?? 0);
  const free =
    (pages('free') + pages('inactive') + pages('speculative')) * page;
  const usage = said('sysctl', '-n', 'vm.swapusage');
  return {
    load,
    freeGB: Number((free / GB).toFixed(1)),
    swapMB: Number(/used = ([\d.]+)M/.exec(usage)?.[1] ?? 0),
  };
}

type Row = Omit<BenchRow, 'pass' | 'round' | 'before' | 'after'>;
/** This run's file: written by one Playwright run, whichever of its workers. */
type File = BenchResults & { run: number; [section: string]: unknown };

/** What the page runs on, asked once a file. */
async function metaOf(page: Page): Promise<BenchResults['meta']> {
  const browser = page.context().browser();
  const adapter = await gate<{ fallback: boolean | null }>(
    page,
    'adapter',
  ).catch((error: unknown) => ({ fallback: null, error: String(error) }));
  const mac = (name: string) => (onMac ? said('sysctl', '-n', name) : '');
  return {
    commit:
      process.env.PERF_COMMIT ?? said('git', 'rev-parse', '--short', 'HEAD'),
    date: new Date().toISOString(),
    where: process.env.GITHUB_ACTIONS ? 'runner' : onMac ? 'mac' : 'other',
    machine: {
      chip: mac('machdep.cpu.brand_string') || cpus()[0]?.model,
      model: mac('hw.model'),
      // The same GPU work takes another time on another macOS (E-24).
      system: onMac ? said('sw_vers', '-productVersion') : release(),
      cores: cpus().length,
      memoryGB: Number((totalmem() / GB).toFixed(1)),
      gpu: onMac
        ? /Total Number of Cores: (\S+)/.exec(
            said('system_profiler', 'SPDisplaysDataType'),
          )?.[1]
        : undefined,
    },
    browser: `${browser?.browserType().name()} ${browser?.version()}`,
    software: adapter.fallback === true,
    adapter,
    deviceMemory: await page.evaluate(
      () => (window as unknown as { __memory?: number }).__memory,
    ),
    memory: MEMORY ? `${MEMORY} GiB` : 'the browser’s',
    runs: RUNS,
  };
}

/** Changes the results file: a new one the first time in a run. */
async function change(page: Page, make: (file: File) => void) {
  const path = resultsFile();
  const kept = existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as File)
    : null;
  const file =
    kept && (ROUND || kept.run === process.ppid)
      ? kept
      : {
          run: process.ppid,
          meta: await metaOf(page),
          passes: PASSES,
          rows: [],
          sections: [],
        };
  make(file);
  writeFileSync(path, `${JSON.stringify(file, null, 1)}\n`);
}

/** Keeps the GPU engine's row, with the machine it was taken on. */
const keepRow = (page: Page, pass: number, before: MachineState, row: Row) =>
  change(page, (file) => {
    file.rows.push({
      ...row,
      pass,
      ...(ROUND ? { round: ROUND } : {}),
      before,
      after: machineState(),
    });
  });

/** Writes a section into the results file, and how long it took. */
const keep = (
  page: Page,
  pass: number,
  section: string,
  value: unknown,
  began: number,
) =>
  change(page, (file) => {
    const of = [
      ROUND ? `round ${ROUND + 1}` : '',
      pass ? `pass ${pass + 1}` : '',
    ].filter(Boolean);
    file[of.length ? `${section} (${of.join(', ')})` : section] = value;
    file.sections?.push({ pass, section, ms: Date.now() - began });
  });

/** A hook's result for one row, as the file keeps it. */
type Result = {
  timing?: Timing;
  passthrough?: boolean;
  models?: number[];
  strokes?: number[];
  shots?: { given: number; own: number };
  banded?: boolean;
  empty?: number;
  error?: string;
};
const rowOf = ({
  timing,
  ...rest
}: Result): Omit<Row, 'section' | 'name' | 'at'> => ({
  ...rest,
  ...(timing ? { ms: timing.ms, median: timing.median } : {}),
});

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
    await startBench(page);
  }
  return result;
}

const isError = <T>(value: T): value is T & { error: string } =>
  !!value && typeof value === 'object' && 'error' in value && !!value.error;

/** `measure` for a row: its error beside the rest. */
const measuredRow = (page: Page, name: string, input: unknown) =>
  measure<Result>(page, name, input) as Promise<Result>;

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

/**
 * A merge not lined up, only when asked for by name: with a small
 * `PERF_MEMORY`, how long its bands take alone (a build from before these
 * rows has no such one of its own).
 */
const UNALIGNED: Plan['heavy'][number] = {
  name: 'stack × 16 median, not lined up',
  kind: 'stack',
  given: {
    mode: 'median',
    align: false,
    photos: Array.from({ length: 15 }, (_, k) => `bench-same ${k + 1}`),
  },
};

/** The rows there are; those asked for that aren't fail before any is measured. */
async function planOf(page: Page) {
  const plan = await gate<Plan>(page, 'performance-plan');
  if (ROWS.includes(UNALIGNED.name)) plan.heavy.push(UNALIGNED);
  const names = rowsOf(plan);
  const unknown = [...ROWS, ...SKIPPED].filter((name) => !names.includes(name));
  if (unknown.length) {
    throw new Error(
      `PERF_ROWS, PERF_SKIP: no row "${unknown.join('", "')}". The rows: ${names.join('; ')}`,
    );
  }
  return plan;
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(0);
  await page.addInitScript((gib) => {
    const own = Object.getOwnPropertyDescriptor(
      Navigator.prototype,
      'deviceMemory',
    );
    Object.assign(window, { __memory: own?.get?.call(navigator) });
    if (!gib) return;
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      get: () => gib,
    });
  }, MEMORY);
});

if (measuring) {
  test('the rows asked for are rows (PERF_ROWS)', async ({ page }) => {
    await startBench(page);
    await planOf(page);
  });
}

for (let pass = 0; pass < PASSES && measuring; pass++) {
  const passOf = PASSES > 1 ? ` (pass ${pass + 1} of ${PASSES})` : '';

  test(`each layer on both engines (G5)${passOf}`, async ({ page }) => {
    test.skip(!wanted('layers'), 'PERF_ONLY leaves it out');
    await startBench(page);
    const began = Date.now();
    const plan = await planOf(page);
    const kinds = (KINDS.length ? KINDS : plan.kinds).filter(asked);
    const out: Record<
      string,
      Record<string, Partial<Record<Engine, Result>> | LongRunning>
    > = {};
    const errors: Record<string, string> = {};
    // A size at a time: the bench's pictures are kept a few sizes at a time.
    for (const size of sizes) {
      heading(
        `layers at ${size} (ms, median of ${RUNS})${passOf}   8-bit     GPU   8-bit/GPU`,
      );
      for (const kind of kinds) {
        const row: Partial<Record<Engine, Result>> = {};
        const engines = ENGINES.filter(
          (engine) => engine === 'canvas' || plan.gpu.includes(kind),
        );
        for (const engine of engines) {
          const before = machineState();
          const result = await measuredRow(page, 'performance-layer', {
            kind,
            engine,
            runs: RUNS,
            ...SIZES[size],
          });
          row[engine] = result;
          if (isError(result)) {
            errors[`${kind} ${size} ${engine}`] = result.error;
          }
          if (engine === 'gpu') {
            await keepRow(page, pass, before, {
              section: 'layers',
              name: kind,
              at: size,
              ...rowOf(result),
            });
          }
        }
        const long = LONG_RUNNING[kind];
        out[kind] = {
          ...out[kind],
          [size]: row,
          ...(long ? { longRunning: long } : {}),
        };
        const flags = [
          ...[row.canvas, row.gpu].map(
            (each) => each?.error ?? (each?.passthrough ? 'nothing to do' : ''),
          ),
          row.gpu?.models ? `models ${row.gpu.models.join(' ')}` : '',
          long && 'long-running (G5 exception): held to its preview alone',
        ]
          .filter(Boolean)
          .join('; ');
        console.log(
          `${kind.padEnd(24)}${ms(row.canvas?.timing)}${ms(row.gpu?.timing)}${ratio(row.canvas?.timing, row.gpu?.timing)}  ${flags}`,
        );
      }
      for (const heavy of plan.heavy) {
        const { name, kind, given, again, previewOnly, work } = heavy;
        if (!asked(name)) continue;
        if (KINDS.length && !KINDS.includes(kind)) continue;
        if (previewOnly && size !== 'preview') continue;
        // The GPU engine's time is what G5 holds; the 8-bit one's at these
        // settings (a stack of 16 takes minutes) is left out.
        if (!plan.gpu.includes(kind)) continue;
        const before = machineState();
        const result = await measuredRow(page, 'performance-layer', {
          kind,
          engine: 'gpu',
          runs: RUNS,
          given,
          again,
          work,
          ...SIZES[size],
        });
        if (isError(result)) errors[`${name} ${size} gpu`] = result.error;
        // There was something to fill; at the sizes G5 judges, as much as
        // the shots were made to leave.
        if (result.empty !== undefined) {
          expect.soft(result.empty, name).toBeGreaterThan(0);
          const set = TURNED_EMPTY[size];
          if (set) {
            expect.soft(Math.abs(result.empty - set), name).toBeLessThan(0.005);
          }
        }
        await keepRow(page, pass, before, {
          section: 'heavy',
          name,
          at: size,
          ...rowOf(result),
        });
        out[`heavy: ${name}`] = {
          ...out[`heavy: ${name}`],
          [size]: { gpu: result },
        };
        const after = machineState();
        const flags = [
          result.error,
          result.passthrough && 'nothing to do',
          result.shots &&
            `${result.shots.given} shots, ${result.shots.own} of their own`,
          result.banded && 'a band at a time',
          result.empty !== undefined &&
            `${(result.empty * 100).toFixed(2)} % clear`,
          `load ${before.load}, ${before.freeGB} GB free → load ${after.load}, ${after.freeGB} GB free`,
        ]
          .filter(Boolean)
          .join('; ');
        console.log(
          `${`  ${name}`.padEnd(24)}${ms(undefined)}${ms(result.timing)}  ${flags}`,
        );
      }
    }
    await keep(page, pass, 'layers', out, began);
    noErrors(errors);
  });

  test(`the typical chain end to end, and its GPU memory (G5)${passOf}`, async ({
    page,
  }) => {
    test.skip(!wanted('chain') || !asked('chain'), 'left out');
    await startBench(page);
    const began = Date.now();
    const plan = await planOf(page);
    heading(`chain: ${plan.chain.join(' → ')}`);
    heading('size        8-bit     GPU   8-bit/GPU   GPU upload');
    const out: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const size of sizes) {
      type Chain = Result & {
        upload?: Timing;
        memory?: Record<string, number>;
      };
      const row: Partial<Record<Engine, Chain>> = {};
      for (const engine of ENGINES) {
        const before = machineState();
        const result: Chain = await measuredRow(page, 'performance-chain', {
          engine,
          runs: RUNS,
          memory: engine === 'gpu' && size === '24mp',
          ...SIZES[size],
        });
        row[engine] = result;
        if (isError(result)) errors[`chain ${size} ${engine}`] = result.error;
        if (engine === 'gpu') {
          const { timing, error } = result;
          await keepRow(page, pass, before, {
            section: 'chain',
            name: 'chain',
            at: size,
            ...rowOf({ timing, error }),
          });
        }
      }
      out[size] = row;
      const { canvas, gpu } = row;
      console.log(
        `${size.padEnd(10)}${ms(canvas?.timing)}${ms(gpu?.timing)}${ratio(canvas?.timing, gpu?.timing)}${ms(gpu?.upload)}`,
      );
      if (gpu?.memory) {
        const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;
        console.log(
          `  GPU memory at ${size}: peak textures ${mb(gpu.memory.peakTextureBytes)} (${gpu.memory.texturesMade} made), peak buffers ${mb(gpu.memory.peakBufferBytes)}, pool after ${mb(gpu.memory.pooledBytes)}`,
        );
      }
    }
    await keep(page, pass, 'chain', { layers: plan.chain, sizes: out }, began);
    noErrors(errors);
  });

  test(`a slider dragged: live frames on the preview, then full size (G5)${passOf}`, async ({
    page,
  }) => {
    test.skip(!wanted('slider') || !asked('slider'), 'left out');
    await startBench(page);
    const began = Date.now();
    await planOf(page);
    const out: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    heading(
      'slider on the 24 MP photo (ms)          8-bit     GPU   8-bit/GPU',
    );
    type Slider = {
      dragged: string;
      timing: Timing;
      breakdown?: {
        parts: { steps: number; thumbnails: number; frame: number };
        each?: {
          kind: string;
          ms: number;
          writes: number;
          writeMs: number;
          refused: number;
        }[];
      };
    };
    const from = sizes.includes('small') ? SIZES.small : SIZES['24mp'];
    // Each of the four on its own, with the machine as it was then: what
    // full size leaves behind is not the drag's.
    for (const section of ['live', 'settle'] as const) {
      for (const at of ['bottom', 'top'] as const) {
        const row: Partial<Record<Engine, Slider | { error: string }>> = {};
        for (const engine of ENGINES) {
          const before = machineState();
          const result = await measure<Slider>(page, 'performance-slider', {
            engine,
            runs: RUNS,
            width: from.width,
            height: from.height,
            live: section === 'live',
            at,
          });
          row[engine] = result;
          if (isError(result)) {
            errors[`slider ${section} ${at} ${engine}`] = result.error;
          }
          if (engine !== 'gpu') continue;
          await keepRow(page, pass, before, {
            section,
            name: isError(result)
              ? `slider (${at})`
              : `${result.dragged} (${at})`,
            at:
              from === SIZES.small
                ? 'small'
                : section === 'live'
                  ? 'preview'
                  : '24mp',
            ...rowOf(isError(result) ? result : { timing: result.timing }),
          });
        }
        out[`${section} ${at}`] = row;
        const canvas = isError(row.canvas) ? undefined : row.canvas;
        const gpu = isError(row.gpu) ? undefined : row.gpu;
        const words = `${section === 'live' ? 'live, preview' : 'settle, full'}: ${canvas?.dragged ?? gpu?.dragged} (${at})`;
        console.log(
          `${words.padEnd(38)}${ms(canvas?.timing)}${ms(gpu?.timing)}${ratio(canvas?.timing, gpu?.timing)}`,
        );
        // Where the GPU's goes: one more run part by part, then (a settle
        // from the bottom) each step on its own on the one under it.
        if (!gpu?.breakdown) continue;
        const { parts, each } = gpu.breakdown;
        console.log(
          `  one run: steps ${parts.steps} ms, then thumbnails ${parts.thumbnails} ms, then frame ${parts.frame} ms`,
        );
        if (!each) continue;
        console.log(
          `  each step on its own: ${each.map(({ kind, ms: took, writes, writeMs, refused }) => `${kind} ${took}${writes ? ` (${writes} written to the scratch in ${writeMs} ms, ${refused} refused)` : ''}`).join(', ')} (ms)`,
        );
      }
    }
    await keep(page, pass, 'slider', out, began);
    noErrors(errors);
  });

  test(`a 24 MP export: 8-bit JPEG and 16-bit TIFF (G5)${passOf}`, async ({
    page,
  }) => {
    test.skip(!wanted('export') || !asked('export'), 'left out');
    await startBench(page);
    const began = Date.now();
    await planOf(page);
    const out: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    type Files = Record<
      string,
      { timing: Timing; bytes: number; note?: string }
    >;
    for (const engine of ENGINES) {
      const before = machineState();
      const result = await measure<Files>(page, 'performance-export', {
        engine,
        runs: RUNS,
        width: SIZES['24mp'].width,
        height: SIZES['24mp'].height,
      });
      out[engine] = result;
      if (isError(result)) errors[`export ${engine}`] = result.error;
      if (engine !== 'gpu') continue;
      for (const file of ['jpeg', 'tiff16']) {
        await keepRow(page, pass, before, {
          section: 'export',
          name: file,
          at: '24mp',
          ...rowOf(isError(result) ? result : { timing: result[file].timing }),
        });
      }
    }
    heading('export at 24 MP (ms)     8-bit     GPU   8-bit/GPU');
    for (const file of ['jpeg', 'tiff16']) {
      const pick = (engine: Engine) => {
        const result = out[engine];
        return !result || isError(result) ? undefined : (result as Files)[file];
      };
      const notes = (['canvas', 'gpu'] as const)
        .map(
          (engine) => pick(engine)?.note && `${engine}: ${pick(engine)?.note}`,
        )
        .filter(Boolean)
        .join('; ');
      console.log(
        `${file.padEnd(22)}${ms(pick('canvas')?.timing)}${ms(pick('gpu')?.timing)}${ratio(pick('canvas')?.timing, pick('gpu')?.timing)}  ${notes}`,
      );
    }
    await keep(page, pass, 'export', out, began);
    noErrors(errors);
  });

  test(`the Filter Gallery's CPU float bridge against the 8-bit path, 24 MP (G5)${passOf}`, async ({
    page,
  }) => {
    test.skip(!wanted('gallery'), 'PERF_ONLY leaves it out');
    await startBench(page);
    const began = Date.now();
    const plan = await planOf(page);
    const out: Record<
      string,
      Record<string, Partial<Record<Engine, Result>>>
    > = {};
    const errors: Record<string, string> = {};
    for (const at of sizesOr('24mp')) {
      heading(
        `gallery at ${at} (ms, median of ${RUNS})   8-bit     GPU   8-bit/GPU`,
      );
      for (const effect of plan.gallery) {
        if (!asked(`gallery ${effect}`)) continue;
        const row: Partial<Record<Engine, Result>> = {};
        for (const engine of ENGINES) {
          const before = machineState();
          const result = await measuredRow(page, 'performance-layer', {
            kind: 'gallery',
            given: { effect },
            engine,
            runs: RUNS,
            ...SIZES[at],
          });
          row[engine] = result;
          if (isError(result))
            errors[`gallery ${effect} ${at} ${engine}`] = result.error;
          if (engine === 'gpu') {
            await keepRow(page, pass, before, {
              section: 'gallery',
              name: `gallery ${effect}`,
              at,
              ...rowOf(result),
            });
          }
        }
        out[effect] = { ...out[effect], [at]: row };
        const flags = [row.canvas, row.gpu].map(
          (each) => each?.error ?? (each?.passthrough ? 'nothing to do' : ''),
        );
        console.log(
          `${effect.padEnd(30)}${ms(row.canvas?.timing)}${ms(row.gpu?.timing)}${ratio(row.canvas?.timing, row.gpu?.timing)}  ${flags.filter(Boolean).join('; ')}`,
        );
      }
    }
    await keep(page, pass, 'gallery', out, began);
    noErrors(errors);
  });

  test(`denoise's 2048 px preview, our part: a model that answers at once (G5)${passOf}`, async ({
    page,
  }) => {
    test.skip(!wanted('denoise') || !asked('denoise our part'), 'left out');
    await stubDenoiseModel(page, { instant: true });
    await start(page);
    await openImage(page, photo('models.png', 64, 64));
    const began = Date.now();
    const out: Partial<Record<SizeName, Result>> = {};
    const errors: Record<string, string> = {};
    for (const at of sizesOr('preview')) {
      const before = machineState();
      const result = await measuredRow(page, 'performance-layer', {
        kind: 'denoise',
        engine: 'gpu',
        runs: RUNS,
        ...SIZES[at],
      });
      out[at] = result;
      if (isError(result)) errors[`denoise ${at}`] = result.error;
      await keepRow(page, pass, before, {
        section: 'denoise',
        name: 'denoise our part',
        at,
        ...rowOf(result),
      });
      heading(
        `denoise at ${at}, our part${passOf}: ${result.timing?.median} ms${result.passthrough ? ', nothing to do' : ''}`,
      );
    }
    await keep(page, pass, 'denoise', out, began);
    noErrors(errors);
  });
}

/** The rows looked into (`passes`), with what the table has over its budget: what E-04 mends. */
const LOOKED_INTO = [
  'transform angle + fill',
  'transform 45° + fill',
  'inpaint large hole',
  'inpaint half the picture, nothing to sample',
];

/** The rows over their budget in this run's table, each at its size. */
function overRows(): { name: string; at: SizeName }[] {
  const path = resultsFile();
  if (!existsSync(path)) return [];
  const results = JSON.parse(readFileSync(path, 'utf8')) as BenchResults;
  return judge(results).flatMap(({ verdict, section, name, at }) =>
    verdict === '넘음' &&
    at in SIZES &&
    ['layers', 'heavy', 'gallery'].includes(section)
      ? [{ name, at: at as SizeName }]
      : [],
  );
}

/** What each row that times one layer runs, by its name. */
const layerRowsOf = (
  plan: Plan,
): {
  name: string;
  kind: string;
  given?: Record<string, unknown>;
  work?: string;
}[] => [
  ...plan.gpu.map((kind) => ({ name: kind, kind })),
  ...plan.heavy,
  ...plan.gallery.map((effect) => ({
    name: `gallery ${effect}`,
    kind: 'gallery',
    given: { effect },
  })),
];

/**
 * How long the GPU is asked nothing before the last runs of `asks`: past
 * the 1–3 s after which a runner's Mac was slow to write a picture again,
 * and the 3 s the pool keeps its buffers (docs/build/items/E-24.md).
 */
const REST_MS = 4000;

type Hold = { ms: number; of: string };
const heldBy = (hold: Hold | null) =>
  hold ? `${hold.ms} ms (${hold.of})` : 'not the same submits';

if (wanted('asks')) {
  test('what each row asks of the GPU: its longest submit, the bytes read back', async ({
    page,
  }) => {
    await startBench(page);
    const began = Date.now();
    const rows = layerRowsOf(await planOf(page));
    const out: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const size of sizes) {
      const { width, height } = SIZES[size];
      for (const { name: row, kind, given, work } of rows) {
        if (!ROWS.includes(row)) continue;
        const name = `${row} ${size}`;
        const before = machineState();
        const result = await measure<{
          longest: number[];
          apart: number[];
          byMedian: Hold | null;
          rested: { apart: number[]; byMedian: Hold | null };
          submits: number;
          readBytes: number;
          reads: number;
          largestRead: number;
        }>(page, 'performance-asks', {
          kind,
          given,
          work,
          runs: RUNS,
          rest: REST_MS,
          ...SIZES[size],
        });
        const after = machineState();
        out[name] = { ...result, before, after };
        if (isError(result)) {
          errors[name] = result.error;
          continue;
        }
        const { longest, apart, byMedian, rested } = result;
        const { submits, readBytes, reads, largestRead } = result;
        const read = (100 * readBytes) / (width * height * 16);
        console.log(
          `${name.padEnd(34)} longest ${longest.join(' ')} ms, each alone ${apart.join(' ')} ms, by median ${heldBy(byMedian)}, after ${REST_MS / 1000} s of rest ${rested.apart.join(' ')} ms, by median ${heldBy(rested.byMedian)} of ${submits} submits, ${(readBytes / 1e6).toFixed(1)} MB read (${read.toFixed(1)} %) in ${reads}, ${(largestRead / 1e6).toFixed(1)} MB the largest; swap ${before.swapMB} → ${after.swapMB} MB`,
        );
      }
    }
    await keep(page, 0, 'asked of the GPU', out, began);
    noErrors(errors);
  });
}

if (wanted('passes')) {
  test('where a run goes: the GPU’s time by pass, the CPU’s between them', async ({
    page,
  }) => {
    await startBench(page);
    const began = Date.now();
    const plan = await planOf(page);
    const names = ROWS.length ? ROWS : LOOKED_INTO;
    const out: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    const rows = layerRowsOf(plan);
    const looked = names.map((name) => ({ name, at: sizes[0] }));
    for (const over of ROWS.length ? [] : overRows()) {
      if (looked.some(({ name, at }) => name === over.name && at === over.at)) {
        continue;
      }
      looked.push(over);
    }
    for (const { name: row, at: size } of looked) {
      const found = rows.find((each) => each.name === row);
      if (!found) continue;
      const { kind, given, work } = found;
      const name = `${row} ${size}`;
      type Watched = {
        ms: number;
        passes: { pass: string; count: number; ms: number }[];
        gaps: { from: string; to: string; at: number; ms: number }[];
      };
      const result = await measure<Watched | null>(page, 'performance-passes', {
        kind,
        given,
        work,
        ...SIZES[size],
      });
      out[name] = result;
      if (isError(result)) {
        errors[name] = result.error;
        continue;
      }
      if (!result) {
        heading(`${name}: this adapter times no passes`);
        continue;
      }
      const timed = result.passes.reduce((sum, { ms }) => sum + ms, 0);
      heading(
        `${name}: ${result.ms} ms, ${timed.toFixed(1)} of them the GPU's in ${result.passes.reduce((sum, { count }) => sum + count, 0)} kernels`,
      );
      for (const { pass, count, ms } of result.passes.slice(0, 40)) {
        console.log(`  ${pass.padEnd(44)}${`${ms}`.padStart(9)}  × ${count}`);
      }
      for (const { from, to, at, ms } of result.gaps) {
        console.log(`  CPU at ${at}: ${ms} ms, ${from} → ${to}`);
      }
    }
    await keep(page, 0, 'time by pass', out, began);
    noErrors(errors);
  });
}

if (wanted('screen')) {
  test('a drag, to the frame on the screen', async ({ page }) => {
    test.skip(!asked('screen drag'), 'left out');
    await start(page);
    const began = Date.now();
    const { width, height } = SIZES[sizes[0]];
    await openImage(page, photo('drag.png', width, height));
    const plan = await planOf(page);
    for (const kind of plan.chain) await addLayer(page, `layer:${kind}`);
    const { dock } = ui(page);
    await expect(page.locator('[data-stage]')).toHaveAttribute(
      'aria-busy',
      'false',
      { timeout: 60_000 },
    );
    await dock.getByRole('button', { name: 'Adjust' }).click();
    const ruler = page.getByRole('slider').first();
    const box = await ruler.boundingBox();
    if (!box) throw new Error('No ruler to drag.');
    // From a pointer's move to the first frame shown after the stage drew
    // what it changed: a move at a time, the next once it shows.
    await page.evaluate(() => {
      const waits: number[] = [];
      let moved = 0;
      addEventListener(
        'pointermove',
        () => {
          moved ||= performance.now();
        },
        true,
      );
      const { drawImage } = CanvasRenderingContext2D.prototype;
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...args: unknown[]
      ) {
        if (moved && this.canvas.closest('[data-stage]')) {
          const from = moved;
          moved = 0;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => waits.push(performance.now() - from)),
          );
        }
        return (drawImage as (...given: unknown[]) => void).apply(this, args);
      } as typeof drawImage;
      Object.assign(window, { __waits: waits });
    });
    const waits = () =>
      page.evaluate(() => (window as unknown as { __waits: number[] }).__waits);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const before = machineState();
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= 20; step++) {
      const shown = (await waits()).length;
      await page.mouse.move(x + step * 6, y);
      await expect
        .poll(async () => (await waits()).length, { intervals: [20] })
        .toBeGreaterThan(shown);
    }
    await page.mouse.up();
    // The first is the drag's start.
    const ms = (await waits())
      .slice(1)
      .map((each) => Math.round(each * 10) / 10);
    const median = [...ms].sort((a, b) => a - b)[ms.length >> 1];
    await keepRow(page, 0, before, {
      section: 'screen',
      name: 'screen drag',
      at: sizes[0],
      ms,
      median,
    });
    heading(
      `a drag, to the frame on the screen: ${median} ms (${ms.join(' ')})`,
    );
    await keep(page, 0, 'screen drag', ms, began);
  });

  test('denoise with the real model, to its preview', async ({ page }) => {
    test.skip(!asked('screen denoise'), 'left out');
    await start(page);
    const began = Date.now();
    const before = machineState();
    const row = {
      section: 'screen',
      name: 'screen denoise',
      at: '24mp',
    } as const;
    try {
      const photoId = await openImage(
        page,
        photo('noise.png', SIZES['24mp'].width, SIZES['24mp'].height),
      );
      await call(page, 'show', { what: 'photo', photoId });
      // Downloaded first, apart: about 91 MB, and ONNX Runtime with it.
      await call(page, 'manage_model', { item: 'denoise', action: 'download' });
      const from = Date.now();
      const { stepId } = await addLayer(page, 'layer:denoise');
      await expect
        .poll(
          () =>
            page.evaluate(
              ([photo, step]) =>
                (
                  window as unknown as {
                    __photoE2E: {
                      photoShown(id: string): { previews: string[] };
                    };
                  }
                ).__photoE2E
                  .photoShown(photo)
                  .previews.includes(step),
              [photoId, stepId as string],
            ),
          { timeout: 600_000, intervals: [50] },
        )
        .toBe(true);
      const ms = Date.now() - from;
      await keepRow(page, 0, before, { ...row, ms: [ms], median: ms });
      heading(`denoise with the real model: ${ms} ms to its preview`);
    } catch (error) {
      // No network: this row alone failed.
      await keepRow(page, 0, before, { ...row, error: String(error) });
      throw error;
    }
    await keep(page, 0, 'screen denoise', null, began);
  });
}

test('what the numbers say (G5)', async () => {
  const compare = (process.env.PERF_COMPARE ?? '').split(',').filter(Boolean);
  const read = (path: string) =>
    JSON.parse(readFileSync(path, 'utf8')) as BenchResults;
  if (compare.length) {
    const files = compare.map(read);
    const rows = compared(
      files.filter((_, k) => k % 2 === 0),
      files.filter((_, k) => k % 2 === 1),
    );
    heading('before → after, by turns (ms)');
    for (const { name, at, before, after, ratio, quicker } of rows) {
      console.log(
        `${name} (${at}): ${before.join(' ')} → ${after.join(' ')}, ${ratio.toFixed(2)}×, ${quicker ? 'quicker' : 'not past their spread'}`,
      );
    }
    return;
  }
  const path = process.env.PERF_JUDGE ?? resultsFile();
  test.skip(!existsSync(path), 'nothing was measured');
  const results = read(path);
  test.skip(!results.rows?.length, 'the GPU engine was not measured');
  const words = report(results);
  writeFileSync(path.replace(/\.json$/, '.md'), words);
  // What the command takes again (`scripts/bench-engine.sh`).
  if (measuring) {
    writeFileSync(
      path.replace(/\.json$/, '.again'),
      noisyRows(results).join('; '),
    );
  }
  console.log(words);
});
