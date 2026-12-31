import { afterEach, describe, expect, it, vi } from 'vitest';

import { gpuRenderers } from '../../src/layers/gpu-renderers';
import type { FusedLayer } from '../../src/render/gpu/math/fused';
import type { Picture } from '../../src/render/gpu/picture';
import { chainsOf, pixelsAt } from '../../src/render/pipeline';
import type { StepJob, StepReport } from '../../src/render/protocol';
import { type PhotoState, photos, type Work } from '../../src/render/state';
import { pictureOf } from '../../src/render/surface';
import {
  openStand,
  standDevice,
  standPicture,
  standSurface,
} from './stand-ins';

/*
 * Adjustments in a row at full size run as one pass (`pipeline.ts`'s
 * `fusedAt`), as the preview runs them: from the closest step kept below,
 * a step that isn't one (a mask, a board) ending the run; only the last
 * keeps its pixels, the ones before are computed again from below when
 * asked for; every step reports, each with its own thumbnail, those
 * before the last from the run's input at the preview's size.
 *
 * The GPU is stood in for: a fused pass is a new picture that says what
 * it ran on and which passes; a thumbnail says which picture it was made
 * from; a picture made smaller says so.
 */

type Made = Picture & { on?: Picture; passes?: number; small?: true };

const gpu = vi.hoisted(() => ({
  device: null as GPUDevice | null,
  fused: [] as { on: Picture; layers: FusedLayer[] }[],
  thumbs: [] as Picture[],
}));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
}));
vi.mock('../../src/render/gpu/math/fused', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/math/fused')>()),
  fusedPicture: (_: GPUDevice, on: Picture, layers: FusedLayer[]) => {
    gpu.fused.push({ on, layers });
    const made = standPicture(
      new Float32Array(on.width * on.height * 4),
      on.width,
      on.height,
    ) as Made;
    made.on = on;
    made.passes = layers.length;
    return made;
  },
}));
vi.mock('../../src/render/gpu/copies', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/copies')>()),
  scaledPicture: (
    _: GPUDevice,
    on: Picture,
    size: { width: number; height: number },
  ) => {
    const made = standPicture(
      new Float32Array(4),
      size.width,
      size.height,
    ) as Made;
    made.on = on;
    made.small = true;
    return made;
  },
}));
vi.mock('../../src/render/gpu/readout', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/readout')>()),
  thumbnailFileOf: async (_: GPUDevice, picture: Picture) => {
    gpu.thumbs.push(picture);
    return new Blob();
  },
}));

const { device } = standDevice();
gpu.device = device;

/** An exposure step, `masked` by a box (then not a point pass). */
const exposure = (id: string, stops: number, masked = false): StepJob => ({
  id,
  enabled: true,
  layers: [
    {
      id: `${id} layer`,
      kind: 'exposure',
      props: {
        exposure: stops,
        ...(masked
          ? {
              mask: 'rect',
              maskArea: { x: 0, y: 0, width: 0.5, height: 0.5 },
            }
          : {}),
      },
    },
  ],
});

/** A photo `width` × `height` whose last run is `jobs`. */
function photoOf(jobs: StepJob[], width = 40, height = 20): PhotoState {
  const photo = openStand(
    photos,
    'photo',
    1,
    standSurface(device, new Float32Array(width * height * 4), width, height),
  );
  photo.jobs = jobs;
  photo.chains = chainsOf(jobs);
  return photo;
}

/** Work that is always wanted, its step reports in `told`. */
function workOf(told: StepReport[]): Work {
  return {
    live: () => true,
    status: () => {},
    report: (report) => told.push(report),
  };
}

const settled = () => new Promise((done) => setTimeout(done, 0));

const original = gpuRenderers.exposure;
afterEach(() => {
  gpuRenderers.exposure = original;
  photos.clear();
  gpu.fused.length = 0;
  gpu.thumbs.length = 0;
});

describe('adjustments in a row at full size', () => {
  it('run as one pass, the last keeping the pixels, every step reporting', async () => {
    const photo = photoOf([
      exposure('a', 0.5),
      exposure('b', 1),
      exposure('c', -1),
    ]);
    const source = pictureOf(photo.source as never);
    const told: StepReport[] = [];
    const node = await pixelsAt(photo, 2, workOf(told));
    await settled();
    // One pass of all three makes the result; the others, one and two of
    // them, are the thumbnails before the last.
    expect(pictureOf(node.surface)).toMatchObject({ on: source, passes: 3 });
    expect(gpu.fused.map((each) => each.layers.length).sort()).toEqual([
      1, 2, 3,
    ]);
    // Only the last keeps its pixels.
    expect(photo.steps.get('a')?.surface).toBeNull();
    expect(photo.steps.get('b')?.surface).toBeNull();
    expect(photo.steps.get('c')?.surface).toBe(node.surface);
    expect(told.map((each) => each.stepId).sort()).toEqual(['a', 'b', 'c']);
    expect(told.every((each) => each.width === 40)).toBe(true);
    // Each its own thumbnail: the last from the result; the ones before
    // from the input (small enough to be the preview's size) run as far.
    const passes = gpu.thumbs.map((each) => (each as Made).passes);
    expect(passes.sort()).toEqual([1, 2, 3]);
    expect(gpu.thumbs).toContain(pictureOf(node.surface));
  });

  it('go on from the closest step kept below', async () => {
    const photo = photoOf([
      exposure('a', 0.5),
      exposure('b', 1),
      exposure('c', -1),
    ]);
    await pixelsAt(photo, 0, workOf([]));
    const kept = pictureOf(photo.steps.get('a')?.surface as never);
    gpu.fused.length = 0;
    const node = await pixelsAt(photo, 2, workOf([]));
    expect(pictureOf(node.surface)).toMatchObject({ on: kept, passes: 2 });
    expect(gpu.fused.map((each) => each.layers.length).sort()).toEqual([1, 2]);
  });

  it('stop at a step that is not a point pass', async () => {
    // Exposure stood in for when it runs on its own: the picture passed on.
    gpuRenderers.exposure = (async (input: Picture) =>
      input) as unknown as typeof original;
    const photo = photoOf([
      exposure('a', 0.5),
      exposure('masked', 1, true),
      exposure('b', 1),
      exposure('c', -1),
    ]);
    const node = await pixelsAt(photo, 3, workOf([]));
    // Only b and c as one; a (alone) and the masked step on their own.
    expect(pictureOf(node.surface)).toMatchObject({
      on: pictureOf(photo.steps.get('masked')?.surface as never),
      passes: 2,
    });
    expect(gpu.fused.map((each) => each.layers.length).sort()).toEqual([1, 2]);
  });

  it('compute a step before the last again from below when asked, its report kept', async () => {
    const photo = photoOf([
      exposure('a', 0.5),
      exposure('b', 1),
      exposure('c', -1),
    ]);
    await pixelsAt(photo, 2, workOf([]));
    await settled();
    const report = photo.steps.get('b')?.report;
    gpu.fused.length = 0;
    gpu.thumbs.length = 0;
    const b = await pixelsAt(photo, 1, workOf([]));
    expect(gpu.fused).toHaveLength(1);
    expect(gpu.fused[0].layers).toHaveLength(2);
    expect(photo.steps.get('b')?.surface).toBe(b.surface);
    expect(photo.steps.get('b')?.report).toBe(report);
    // No thumbnail made again.
    expect(gpu.thumbs).toHaveLength(0);
  });

  it('make the thumbnails before the last on the input at the preview’s size', async () => {
    const photo = photoOf(
      [exposure('a', 0.5), exposure('b', 1), exposure('c', -1)],
      6000,
      4000,
    );
    const node = await pixelsAt(photo, 2, workOf([]));
    await settled();
    const small = gpu.thumbs.filter((each) => (each as Made).on !== undefined);
    const before = gpu.thumbs.filter(
      (each) => each !== pictureOf(node.surface),
    );
    expect(before).toHaveLength(2);
    for (const each of before) {
      expect(((each as Made).on as Made).small).toBe(true);
      expect(each.width).toBe(2048);
    }
    expect(small).toContain(pictureOf(node.surface));
  });
});
