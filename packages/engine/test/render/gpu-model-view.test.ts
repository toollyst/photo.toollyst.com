import { beforeEach, describe, expect, it, vi } from 'vitest';

import { modelViewOf, subjectMaskOf } from '../../src/render/gpu/model-input';
import type { Picture } from '../../src/render/gpu/picture';
import { answerKey } from '../../src/render/models/model-answers';
import { pictureKey } from '../../src/render/strokes/stroke-cache';

/*
 * RT-155: what the models look at on the GPU engine is the picture read in
 * 8 bits (4 B/px, outside the memory budget), so it is made for one look
 * and let go as soon as the model answers; the answer is kept by the
 * picture, so a second run of the same picture (another background for
 * the cutout, a mask of the subject) reads nothing off the GPU and the
 * model doesn't look again.
 */

const seen = vi.hoisted(() => ({
  views: [] as { width: number; height: number; close: () => void }[],
  closed: 0,
  looks: 0,
}));

// The picture read off the GPU: a bitmap that counts its close().
vi.mock('../../src/render/gpu/picture', () => ({
  bitmapOf: async (_device: GPUDevice, picture: Picture) => {
    const view = {
      width: picture.width,
      height: picture.height,
      close: () => {
        seen.closed++;
      },
    };
    seen.views.push(view);
    return view;
  },
}));

// The model's input planes (a canvas in a worker), plain here.
vi.mock('../../src/render/models/model-input', () => ({
  imagenetPlanes: (_input: unknown, width: number, height: number) =>
    new Float32Array(3 * width * height),
}));

// The subject model's stand-in: finds nothing, counting its looks.
vi.mock('../../src/render/models/onnx', async () => {
  const { U2NETP: model } = await import('../../src/models/catalog');
  return {
    whenForgotten: () => {},
    onnxSession: async () => ({
      ort: {
        Tensor: class {
          constructor(
            readonly type: string,
            readonly data: Float32Array,
            readonly dims: number[],
          ) {}
        },
      },
      session: {
        inputNames: ['input'],
        outputNames: ['output'],
        run: async () => {
          seen.looks++;
          return { output: { data: new Float32Array(320 * 320) } };
        },
      },
      model: model.id,
    }),
  };
});

const device = {} as GPUDevice;
const pictureOf = (width: number, height: number) =>
  ({ width, height }) as unknown as Picture;

beforeEach(() => {
  seen.views.length = 0;
  seen.closed = 0;
  seen.looks = 0;
});

describe('what the models look at on the GPU engine', () => {
  it('is let go once the subject model answers, and the answer is kept by the picture', async () => {
    const picture = pictureOf(64, 48);
    const status = () => {};
    const first = await subjectMaskOf(device, picture, status);
    expect(seen.looks).toBeGreaterThan(0);
    expect(seen.views).toHaveLength(1);
    expect(seen.closed).toBe(1);

    // The same picture again: no read off the GPU, no look.
    const looks = seen.looks;
    const again = await subjectMaskOf(device, picture, status);
    expect(again).toBe(first);
    expect(seen.looks).toBe(looks);
    expect(seen.views).toHaveLength(1);
    expect(seen.closed).toBe(1);

    // Another picture is looked at on its own.
    await subjectMaskOf(device, pictureOf(64, 48), status);
    expect(seen.looks).toBeGreaterThan(looks);
    expect(seen.views).toHaveLength(2);
    expect(seen.closed).toBe(2);
  });

  it('runs the model once when two layers ask at once', async () => {
    const picture = pictureOf(32, 32);
    const [a, b] = await Promise.all([
      subjectMaskOf(device, picture, () => {}),
      subjectMaskOf(device, picture, () => {}),
    ]);
    expect(a).toBe(b);
    expect(seen.looks).toBe(1);
    // Each read made for the look is let go.
    expect(seen.closed).toBe(seen.views.length);
  });

  it('gives a view for one run that stands for the picture', async () => {
    const picture = pictureOf(16, 16);
    const view = await modelViewOf(device, picture);
    // A model's answer, and a brush's auto mask, are kept by the picture.
    expect(answerKey(view)).toBe(picture);
    expect(pictureKey(view)).toBe(pictureKey(picture));
    // Each run reads its own; the caller lets it go.
    const other = await modelViewOf(device, picture);
    expect(other).not.toBe(view);
    expect(seen.closed).toBe(0);
  });
});
