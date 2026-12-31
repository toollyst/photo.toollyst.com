import { describe, expect, it } from 'vitest';

import {
  autoAlignFlow,
  autoBlendFlow,
  BITMAP_TOOL,
  isFlowProblem,
  type PhotoDocument,
  settle,
} from '../../src';
import { EMPTY, layered } from '../fixtures';

const W = 160;
const H = 120;

/** Soft blobs at fixed random spots: a scene with no repeats. */
const BLOBS = Array.from({ length: 40 }, (_, i) => {
  const r = (n: number) =>
    (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;
  return { x: r(1) * W, y: r(2) * H, size: 4 + r(3) * 10, light: r(4) * 2 - 1 };
});

/** The scene, `dx`, `dy` pixels to the right and down. */
function scene(dx: number, dy: number) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let value = 128;
      for (const blob of BLOBS) {
        const d2 = (x - dx - blob.x) ** 2 + (y - dy - blob.y) ** 2;
        value += 90 * blob.light * Math.exp(-d2 / (2 * blob.size ** 2));
      }
      data.set([value, value, value, 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

const FULL = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

/** Two Pixels layers: the second's picture is the scene moved 6 px right and 4 up. */
function twoShots() {
  const first = layered(EMPTY, BITMAP_TOOL, {
    values: { asset: 'shot-1', placement: FULL },
  });
  const second = layered(first.photo, BITMAP_TOOL, {
    values: { asset: 'shot-2', placement: FULL },
  });
  const ports = {
    frame: { width: W, height: H },
    // Draws whichever shot is shown alone.
    pixels: async (document: Pick<PhotoDocument, 'steps'>) => {
      const shown = document.steps.find(
        (step) => step.toolId === BITMAP_TOOL && step.enabled,
      );
      return shown?.values.asset === 'shot-2' ? scene(6, -4) : scene(0, 0);
    },
  };
  return { photo: second.photo, ids: [first.id, second.id], ports };
}

describe('autoAlignFlow', () => {
  it('moves each layer onto the bottom one, as one edit', async () => {
    const { photo, ids, ports } = twoShots();
    const flow = await autoAlignFlow(photo, ids, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('Auto-align layers');
    expect(edit?.result).toEqual([ids[1]]);
    if (!edit) return;
    const after = settle(photo, edit);
    const placement = (id: string) =>
      after.steps.find((step) => step.id === id)?.values.placement as {
        x: number;
        y: number;
        width: number;
        corners?: number[];
      };
    expect(placement(ids[0])).toEqual(FULL);
    const moved = placement(ids[1]);
    expect(moved.x * W).toBeCloseTo(-6, 0);
    expect(moved.y * H).toBeCloseTo(4, 0);
    expect(moved.width).toBeCloseTo(1, 2);
    expect(moved.corners).toBeUndefined();
  });

  it('lines up on the reference given, and needs two layers', async () => {
    const { photo, ids, ports } = twoShots();
    const flow = await autoAlignFlow(photo, ids, ports, {
      reference: ids[1],
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    expect(edit?.result).toEqual([ids[0]]);
    const moved = edit?.steps.find((step) => step.id === ids[0])?.values
      .placement as { x: number; y: number };
    expect(moved.x * W).toBeCloseTo(6, 0);
    expect(moved.y * H).toBeCloseTo(-4, 0);
    expect(await autoAlignFlow(photo, [ids[0]], ports)).toEqual({
      problem: 'too-few',
      count: 1,
    });
  });
});

describe('autoBlendFlow', () => {
  /** Stripes on one side, flat gray on the other. */
  const halfSharp = (left: boolean) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const sharp = x < W / 2 === left;
        const value = sharp ? ((x + y) % 2 ? 230 : 30) : 128;
        data.set([value, value, value, 255], (y * W + x) * 4);
      }
    }
    return { width: W, height: H, data };
  };

  it('gives each layer a pixel mask where it is sharpest, as one edit', async () => {
    const { photo, ids } = twoShots();
    const kept: { data: Uint8ClampedArray; samples?: number }[] = [];
    const ports = {
      pixels: async (document: Pick<PhotoDocument, 'steps'>) => {
        const shown = document.steps.find(
          (step) => step.toolId === BITMAP_TOOL && step.enabled,
        );
        return halfSharp(shown?.values.asset === 'shot-1');
      },
      keep: async (picture: { data: Uint8ClampedArray; samples?: 1 | 4 }) => {
        kept.push(picture);
        return `mask-${kept.length}`;
      },
    };
    const flow = await autoBlendFlow(photo, ids, ports, { method: 'stack' });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.assets).toEqual(['mask-1', 'mask-2']);
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('Auto-blend layers');
    if (!edit) return;
    const after = settle(photo, edit);
    const values = (id: string) =>
      after.steps.find((step) => step.id === id)?.values;
    expect(values(ids[0])).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-1',
    });
    expect(values(ids[1])).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-2',
    });
    // Each mask kept as one number a pixel, its alpha (RT-143).
    expect(kept.map((each) => [each.samples, each.data.length])).toEqual([
      [1, W * H],
      [1, W * H],
    ]);
    // The top one's mask: clear on the left, where the bottom one is sharp.
    const alpha = (x: number) => kept[1].data[(H / 2) * W + x];
    expect(alpha(5)).toBe(0);
    expect(alpha(W - 5)).toBe(255);
  });
});
