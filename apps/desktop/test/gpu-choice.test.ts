import { describe, expect, it } from 'vitest';

import {
  afterProbe,
  type GpuRecord,
  gpuKey,
  MISSES_TO_REMEMBER,
  RECHECK_EVERY,
  recordOf,
  relaunchArgs,
  SOFTWARE_ARG,
  type Start,
  startOf,
} from '../electron/gpu-choice';

/*
 * The GPU the app starts the engine on (RT-169): the GPU first, with
 * Chromium's blocklist; with no adapter, one relaunch onto SwiftShader;
 * remembered only after two misses in a row, asked again every few
 * launches and on a new GPU, driver, system or app version; never two
 * relaunches in a row.
 */

const GPU = gpuKey({
  vendorId: 4203,
  deviceId: 0,
  driverVersion: '1.2',
  system: '25.0.0',
});
const APP = '0.1.0';
const ARGV = ['/Applications/Toollyst Photo.app/Contents/MacOS/Toollyst Photo'];
const HARDWARE: Start = { software: false, why: null };

/** A launch: where it starts, what the window finds, and what follows. */
function launch(record: GpuRecord | null, found: 'hardware' | 'none') {
  const start = startOf({ argv: ARGV, record, app: APP, test: false });
  const asked = start.software
    ? found === 'none'
      ? 'software'
      : found
    : found;
  return {
    start,
    ...afterProbe({ found: asked, start, record, gpu: GPU, app: APP }),
  };
}

describe('the GPU the app starts on', () => {
  it('asks the GPU first, Chromium’s blocklist in force, and forgets misses when it answers', () => {
    expect(
      startOf({ argv: ARGV, record: null, app: APP, test: false }),
    ).toEqual(HARDWARE);
    const missed = { gpu: GPU, app: APP, misses: 1, launches: 0 };
    expect(
      afterProbe({
        found: 'hardware',
        start: HARDWARE,
        record: missed,
        gpu: GPU,
        app: APP,
      }),
    ).toEqual({ act: 'go', record: null });
  });

  it('relaunches onto SwiftShader when the window finds no adapter, counting the miss', () => {
    expect(
      afterProbe({
        found: 'none',
        start: HARDWARE,
        record: null,
        gpu: GPU,
        app: APP,
      }),
    ).toEqual({
      act: 'relaunch',
      record: { gpu: GPU, app: APP, misses: 1, launches: 0 },
    });
  });

  it('never relaunches twice in a row: with no adapter on SwiftShader either, it says so', () => {
    const relaunched = startOf({
      argv: [...ARGV, SOFTWARE_ARG],
      record: null,
      app: APP,
      test: false,
    });
    expect(relaunched).toEqual({ software: true, why: 'relaunched' });
    const record = { gpu: GPU, app: APP, misses: 1, launches: 0 };
    expect(
      afterProbe({
        found: 'none',
        start: relaunched,
        record,
        gpu: GPU,
        app: APP,
      }),
    ).toEqual({ act: 'cannot', record });
    expect(
      afterProbe({
        found: 'software',
        start: relaunched,
        record,
        gpu: GPU,
        app: APP,
      }),
    ).toEqual({ act: 'go', record });
  });

  it('isn’t pinned to SwiftShader by one miss: the next launch asks the GPU again', () => {
    const first = launch(null, 'none');
    expect(first.act).toBe('relaunch');
    // A GPU process that crashed once: the GPU answers next time.
    const next = launch(first.record, 'hardware');
    expect(next.start).toEqual(HARDWARE);
    expect(next).toMatchObject({ act: 'go', record: null });
  });

  it('starts on SwiftShader after two misses in a row, asking the GPU again every few launches', () => {
    let record: GpuRecord | null = null;
    for (let miss = 0; miss < MISSES_TO_REMEMBER; miss++) {
      const missed = launch(record, 'none');
      expect(missed.start).toEqual(HARDWARE);
      expect(missed.act).toBe('relaunch');
      record = missed.record;
    }
    const starts: (string | null)[] = [];
    for (let i = 0; i < RECHECK_EVERY * 2; i++) {
      const next = launch(record, 'none');
      starts.push(next.start.why);
      // Never a relaunch from a launch already on SwiftShader.
      if (next.start.software) expect(next.act).toBe('go');
      record = next.record;
    }
    expect(starts.filter((why) => why === 'remembered')).toHaveLength(
      (RECHECK_EVERY - 1) * 2,
    );
    expect(starts.filter((why) => why === null)).toHaveLength(2);
    // The GPU answers on a launch that asks again: forgotten.
    while (startOf({ argv: ARGV, record, app: APP, test: false }).software) {
      record = launch(record, 'hardware').record;
    }
    expect(launch(record, 'hardware')).toMatchObject({
      act: 'go',
      record: null,
    });
  });

  it('asks the GPU again with a new app version, and lets a memory of another GPU or driver go', () => {
    const remembered = { gpu: GPU, app: APP, misses: 2, launches: 0 };
    expect(
      startOf({ argv: ARGV, record: remembered, app: '0.2.0', test: false }),
    ).toEqual(HARDWARE);
    const start = startOf({
      argv: ARGV,
      record: remembered,
      app: APP,
      test: false,
    });
    expect(start.why).toBe('remembered');
    const driver = gpuKey({
      vendorId: 4203,
      deviceId: 0,
      driverVersion: '1.3',
      system: '25.0.0',
    });
    expect(
      afterProbe({
        found: 'software',
        start,
        record: remembered,
        gpu: driver,
        app: APP,
      }),
    ).toEqual({ act: 'go', record: null });
    // A miss on another GPU starts counting again.
    expect(
      afterProbe({
        found: 'none',
        start: HARDWARE,
        record: remembered,
        gpu: driver,
        app: APP,
      }).record,
    ).toEqual({ gpu: driver, app: APP, misses: 1, launches: 0 });
  });

  it('starts on SwiftShader when a test says so', () => {
    expect(startOf({ argv: ARGV, record: null, app: APP, test: true })).toEqual(
      {
        software: true,
        why: 'test',
      },
    );
  });

  it('relaunches with its arguments and the files the window wasn’t given, marked once', () => {
    expect(
      relaunchArgs(
        [...ARGV, '/photos/a.jpg', SOFTWARE_ARG],
        ['/photos/a.jpg', '/photos/b.tif'],
      ),
    ).toEqual(['/photos/a.jpg', '/photos/b.tif', SOFTWARE_ARG]);
  });

  it('reads only a whole record from the data folder', () => {
    const record = { gpu: GPU, app: APP, misses: 1, launches: 0 };
    expect(recordOf(record)).toEqual(record);
    expect(recordOf({ ...record, misses: '1' })).toBeNull();
    expect(recordOf(null)).toBeNull();
  });
});
