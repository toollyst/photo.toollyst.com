// Pure: which GPU the app starts the engine on, and what it does when the
// window finds no adapter (RT-169). Kept apart from Electron so its
// decisions are tested on their own (test/gpu-choice.test.ts); `gpu.ts`
// carries them out.

/** What the window's first ask for a WebGPU adapter found. */
export type Found = 'hardware' | 'software' | 'none';

/**
 * What the app remembers of a machine whose GPU the engine can't use, in
 * its data folder: the GPU (vendor, device, driver, system) and app
 * version it was found on, how many launches in a row found no adapter,
 * and how many launches started on SwiftShader since.
 */
export type GpuRecord = {
  gpu: string;
  app: string;
  misses: number;
  launches: number;
};

/** Marks the launch the app relaunched itself into: on SwiftShader, never relaunched again. */
export const SOFTWARE_ARG = '--photo-gpu=software';

/**
 * Chromium's switches for WebGPU's software adapter: without
 * `enable-unsafe-webgpu` it gives none, and `use-webgpu-adapter` makes it
 * the only one (no blocklisted GPU is used).
 */
export const SOFTWARE_SWITCHES: readonly (readonly [string, string?])[] = [
  ['enable-unsafe-webgpu'],
  ['use-webgpu-adapter', 'swiftshader'],
];

/** Misses in a row before a machine starts on SwiftShader without asking first. */
export const MISSES_TO_REMEMBER = 2;

/** Of the launches that start on SwiftShader by memory, every this many asks the GPU again. */
export const RECHECK_EVERY = 5;

/** Why this launch starts on SwiftShader; null when it asks the GPU first. */
export type Start = {
  software: boolean;
  why: 'relaunched' | 'remembered' | 'test' | null;
};

/** The GPU as a key: what changes with a new driver or system. */
export function gpuKey(info: {
  vendorId?: number;
  deviceId?: number;
  driverVersion?: string;
  system: string;
}): string {
  return [
    info.vendorId ?? '',
    info.deviceId ?? '',
    info.driverVersion ?? '',
    info.system,
  ].join(':');
}

/** A record read from the data folder, or null when it isn't one. */
export function recordOf(value: unknown): GpuRecord | null {
  if (!value || typeof value !== 'object') return null;
  const { gpu, app, misses, launches } = value as Record<string, unknown>;
  if (
    typeof gpu !== 'string' ||
    typeof app !== 'string' ||
    !Number.isInteger(misses) ||
    !Number.isInteger(launches)
  ) {
    return null;
  }
  return { gpu, app, misses: Number(misses), launches: Number(launches) };
}

/**
 * Before the app is ready (its switches are set then): on SwiftShader when
 * it relaunched itself into it, when a test says, or when this app version
 * missed the GPU `MISSES_TO_REMEMBER` launches in a row, but for every
 * `RECHECK_EVERY`th such launch, which asks the GPU again. Otherwise the
 * window asks the GPU first, Chromium's blocklist in force.
 */
export function startOf({
  argv,
  record,
  app,
  test,
}: {
  argv: readonly string[];
  record: GpuRecord | null;
  app: string;
  test: boolean;
}): Start {
  if (test) return { software: true, why: 'test' };
  if (argv.includes(SOFTWARE_ARG)) return { software: true, why: 'relaunched' };
  if (
    record?.app === app &&
    record.misses >= MISSES_TO_REMEMBER &&
    (record.launches + 1) % RECHECK_EVERY !== 0
  ) {
    return { software: true, why: 'remembered' };
  }
  return { software: false, why: null };
}

/** What the app does once the window found its adapter. */
export type Act = 'go' | 'relaunch' | 'cannot';

/**
 * Once the window asked for an adapter: on the GPU, it goes on and forgets
 * any misses; with none there, it relaunches onto SwiftShader, counting
 * the miss (one in a row is not yet remembered: a GPU process that
 * crashed once doesn't pin the machine to SwiftShader). On SwiftShader it
 * goes on, or, with no adapter even there, says the engine can't run:
 * never a second relaunch. A memory made on another GPU, driver, system or
 * app version is let go, and the next launch asks the GPU again.
 */
export function afterProbe({
  found,
  start,
  record,
  gpu,
  app,
}: {
  found: Found;
  start: Start;
  record: GpuRecord | null;
  gpu: string;
  app: string;
}): { act: Act; record: GpuRecord | null } {
  const same = record?.gpu === gpu && record.app === app ? record : null;
  if (start.software) {
    if (found === 'none') return { act: 'cannot', record };
    if (start.why !== 'remembered') return { act: 'go', record };
    return {
      act: 'go',
      record: same ? { ...same, launches: same.launches + 1 } : null,
    };
  }
  if (found !== 'none') return { act: 'go', record: null };
  return {
    act: 'relaunch',
    record: {
      gpu,
      app,
      misses: (same?.misses ?? 0) + 1,
      launches: same ? same.launches + 1 : 0,
    },
  };
}

/**
 * The arguments of the relaunch: this launch's (but the program itself),
 * the files it was asked to open that the window hasn't been given, and
 * the mark that it is the relaunch.
 */
export function relaunchArgs(
  argv: readonly string[],
  waiting: readonly string[],
): string[] {
  const given = argv.slice(1).filter((arg) => arg !== SOFTWARE_ARG);
  return [
    ...given,
    ...waiting.filter((path) => !given.includes(path)),
    SOFTWARE_ARG,
  ];
}
