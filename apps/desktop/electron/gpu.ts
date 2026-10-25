import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';

import { app, type BrowserWindow, dialog } from 'electron';

import { CHANNELS } from './channels';
import {
  afterProbe,
  type Found,
  type GpuRecord,
  gpuKey,
  recordOf,
  relaunchArgs,
  SOFTWARE_SWITCHES,
  type Start,
  startOf,
} from './gpu-choice';
import { HIDDEN } from './hidden';
import { listen } from './ipc';
import { testEnv } from './test-env';

/*
 * The GPU the window's engine computes on (RT-169). The app starts with
 * no WebGPU switches, Chromium's blocklist in force, and the window asks
 * for an adapter first thing (the preload script: the GPU, then the
 * software one). With none, the app relaunches once onto SwiftShader
 * (`enable-unsafe-webgpu` and `use-webgpu-adapter=swiftshader`, so no
 * blocklisted GPU is used), the files it was asked to open passed on; the
 * engine there runs the same, slower, and says so once (the user,
 * 2026-10-25: never refused). Until the window answers, it isn't shown
 * and is given no files; a relaunch with anything open asks the editor
 * first, as quitting does (`closing.ts`). The decisions are
 * `gpu-choice.ts`'s, remembered in the data folder (`gpu.json`).
 *
 * Tests: `PHOTO_DESKTOP_SOFTWARE_GPU=1` starts on SwiftShader;
 * `PHOTO_DESKTOP_NO_GPU=1` is a machine whose GPU gives no adapter
 * (`use-webgpu-adapter=swiftshader` alone, which Chromium then doesn't
 * give either); `PHOTO_DESKTOP_RELAUNCH_LOG` writes the relaunch's
 * arguments there and quits instead of starting again;
 * `PHOTO_DESKTOP_GPU_HOLD=1` holds the window's answer until
 * `globalThis.photoGpuAnswer()` in main.
 */

/**
 * A window that hasn't answered by then (it didn't load, or hangs) says
 * nothing about the GPU: the app goes on as it started, remembering nothing.
 */
const ANSWER_WITHIN_MS = 8_000;

const recordPath = () => join(app.getPath('userData'), 'gpu.json');

function readRecord(): GpuRecord | null {
  try {
    return recordOf(JSON.parse(readFileSync(recordPath(), 'utf8')));
  } catch {
    return null;
  }
}

function writeRecord(record: GpuRecord | null) {
  try {
    writeFileSync(recordPath(), JSON.stringify(record ?? {}));
  } catch {
    // Not remembered: the next launch asks the GPU again.
  }
}

/** Before ready: where this launch starts, and its switches. */
export function chooseGpu(): Start {
  const start = startOf({
    argv: process.argv,
    record: readRecord(),
    app: app.getVersion(),
    test: testEnv('PHOTO_DESKTOP_SOFTWARE_GPU') === '1',
  });
  if (start.software) {
    for (const [name, value] of SOFTWARE_SWITCHES) {
      app.commandLine.appendSwitch(name, value);
    }
  } else if (testEnv('PHOTO_DESKTOP_NO_GPU') === '1') {
    app.commandLine.appendSwitch('use-webgpu-adapter', 'swiftshader');
  }
  return start;
}

/** The GPU as a key: vendor, device, driver and the system it ships with. */
async function thisGpu(): Promise<string> {
  const info = (await app.getGPUInfo('basic').catch(() => ({}))) as {
    gpuDevice?: {
      active?: boolean;
      vendorId?: number;
      deviceId?: number;
      driverVersion?: string;
    }[];
  };
  const device =
    info.gpuDevice?.find((each) => each.active) ?? info.gpuDevice?.[0];
  return gpuKey({ ...device, system: release() });
}

/** Starts again on SwiftShader, or (a test) says how it would. */
function relaunch(waiting: string[]) {
  const args = relaunchArgs(process.argv, waiting);
  const log = testEnv('PHOTO_DESKTOP_RELAUNCH_LOG');
  if (log) appendFileSync(log, `${JSON.stringify(args)}\n`);
  else app.relaunch({ args });
  app.exit(0);
}

/**
 * After ready: hears the window's adapter and acts on it. `restart` asks
 * the editor as quitting does (false: the person stays); `waiting` is the
 * files asked to open that the window hasn't been given. Resolves once
 * the window may be shown and given files.
 */
export function startGpu({
  start,
  window,
  restart,
  waiting,
}: {
  start: Start;
  window: () => BrowserWindow | null;
  restart: () => Promise<boolean>;
  waiting: () => string[];
}): Promise<void> {
  let heard: (found: Found | null) => void = () => {};
  const found = new Promise<Found | null>((resolve) => {
    heard = resolve;
  });
  const hold = testEnv('PHOTO_DESKTOP_GPU_HOLD') === '1';
  listen(CHANNELS.gpu.found, (_, said: unknown) => {
    if (hold) return;
    heard(said === 'hardware' || said === 'software' ? said : 'none');
  });
  if (hold) {
    (globalThis as { photoGpuAnswer?: () => void }).photoGpuAnswer = () =>
      heard('none');
  } else {
    setTimeout(() => heard(null), ANSWER_WITHIN_MS);
  }
  return found.then(async (answer) => {
    if (!answer) return;
    const { act, record } = afterProbe({
      found: answer,
      start,
      record: readRecord(),
      gpu: await thisGpu(),
      app: app.getVersion(),
    });
    writeRecord(record);
    if (act === 'relaunch') {
      // Anything open is the editor's to keep, or the person's to keep.
      if (await restart()) relaunch(waiting());
      return;
    }
    if (act === 'cannot' && !HIDDEN) {
      const win = window();
      const options = {
        type: 'error' as const,
        message: 'Photos can’t be drawn on this computer',
        detail:
          'Its GPU gives the editor nothing it can use, and the software one that draws on the processor didn’t start either. Updating the system or its graphics driver may help.',
      };
      void (win
        ? dialog.showMessageBox(win, options)
        : dialog.showMessageBox(options));
    }
  });
}
