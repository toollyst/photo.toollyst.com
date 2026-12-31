import { describe, expect, it } from 'vitest';

import { toLinear, toSrgb } from '../../src/core/color/color-space';
import type { StepJob } from '../../src/render/protocol';
import { exactSteps } from '../../src/render/scene-exact';

/*
 * The exact result a G3 scene is held to where its golden is wrong
 * (`render/scene-exact.ts`): steps laid as the pipeline lays them, in
 * floats. Shapes and shape masks draw on a canvas (the engine E2E); here,
 * the adjustments, the gradient mask and the boards.
 */

const SIZE = { width: 4, height: 1 };
/** Four grays, opaque, the last past white. */
const SOURCE = Float32Array.from(
  [0.1, 0.4, 0.7, 1.3].flatMap((v) => [v, v, v, 1]),
);

const job = (
  id: string,
  kind: string,
  props: Record<string, unknown>,
  more: Partial<StepJob> = {},
): StepJob => ({ id, enabled: true, layers: [{ id, kind, props }], ...more });

const exposed = (v: number, stops: number) => toSrgb(toLinear(v) * 2 ** stops);

describe('a scene worked out exactly', () => {
  it('brightens in linear light, keeping light past white', async () => {
    const out = await exactSteps(
      SOURCE,
      [job('e', 'exposure', { exposure: 1 })],
      SIZE,
    );
    expect(out[0]).toBeCloseTo(exposed(0.1, 1), 6);
    expect(out[8]).toBeCloseTo(exposed(0.7, 1), 6);
    expect(out[8]).toBeGreaterThan(0.9);
    expect(out[12]).toBeGreaterThan(1.3);
  });

  it('mixes a layer into what is under it by its gradient mask, unclipped', async () => {
    const out = await exactSteps(
      SOURCE,
      [
        job('e', 'exposure', {
          exposure: 1,
          mask: 'linear',
          maskLine: { x1: 0, y1: 0, x2: 1, y2: 0 },
        }),
      ],
      SIZE,
    );
    // All in at the left, none from the right edge on (pixel middles).
    const k = [7 / 8, 5 / 8, 3 / 8, 1 / 8];
    k.forEach((shown, p) => {
      const v = SOURCE[p * 4];
      expect(out[p * 4]).toBeCloseTo(v + (exposed(v, 1) - v) * shown, 6);
    });
  });

  it('draws a board on a clear picture of its own and lays it on at its opacity and blend', async () => {
    const board = 'b';
    const out = await exactSteps(
      SOURCE,
      [
        job('own', 'board', { opacity: 50, blend: 'multiply' }, { board }),
        // On a clear board, Exposure changes nothing that shows.
        job('e', 'exposure', { exposure: 2 }, { board }),
      ],
      SIZE,
    );
    expect([...out]).toEqual([...SOURCE]);
  });

  it('leaves a hidden step and an output layer out', async () => {
    const out = await exactSteps(
      SOURCE,
      [
        job('e', 'exposure', { exposure: 1 }, { enabled: false }),
        job('f', 'encode', {}),
      ],
      SIZE,
    );
    expect([...out]).toEqual([...SOURCE]);
  });

  it('says so for a layer it has no exact result for', async () => {
    await expect(
      exactSteps(SOURCE, [job('b', 'blur', { radius: 2 })], SIZE),
    ).rejects.toThrow(/No exact picture for the layer "blur"/);
  });
});
