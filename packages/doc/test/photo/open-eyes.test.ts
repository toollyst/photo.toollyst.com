import type { PartOf, PixelBox } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type EyesFrom,
  type EyesOpened,
  type Flow,
  isFlowProblem,
  lockLayers,
  type OpenEyesPorts,
  openEyesFlow,
  openedEyesStep,
  type PhotoDocument,
} from '../../src';
import { after, EMPTY, faceAt } from '../fixtures';

/*
 * Another picture's open eyes put on a face, as an edit
 * (docs/build/items/N-04.md): one layer for each face, only as large as the
 * eyes, another picture's in the place of the first.
 */

const FRAME = { width: 1000, height: 800 };

const pixelsOf = (box: PixelBox): PartOf => ({
  ...box,
  data: new Uint8ClampedArray(box.width * box.height * 4).fill(200),
});

function portsFor() {
  let kept = 0;
  const asked: { laid: number; own: PixelBox; theirs: PixelBox }[] = [];
  const ports = {
    frame: FRAME,
    around: async () => [pixelsOf({ x: 0, y: 0, ...FRAME })],
    openEyes: async ({
      laid,
      own,
      theirs,
    }: Parameters<OpenEyesPorts['openEyes']>[0]) => {
      asked.push({ laid: laid.length, own, theirs });
      return { pixels: own, edge: 12 };
    },
    keep: async () => `asset-${++kept}`,
    // A photo of more than one color.
    openedLevels: async () => ({
      shown: 2,
      red: Uint32Array.of(1, 1),
      green: Uint32Array.of(1, 1),
      blue: Uint32Array.of(1, 1),
    }),
  } as unknown as OpenEyesPorts;
  return { ports, asked };
}

const boxOf = (points: readonly number[]) => {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};
const face = (x: number, y = 0.5, size = 0.3) => {
  const points = faceAt(x, y, size);
  return { points, box: boxOf(points) };
};
/** The person elsewhere in a larger picture. */
const from = (points = faceAt(0.6, 0.4, 0.2)): EyesFrom => ({
  points,
  of: { width: 3000, height: 2400 },
  pixels: async (box) => pixelsOf(box),
});

function made(photo: PhotoDocument, flow: Flow<EyesOpened>): PhotoDocument {
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  return after(photo, flow.make(photo, []));
}

describe('the open eyes of another picture', () => {
  it('are one patch over the photo, only as large as the eyes', async () => {
    const { ports, asked } = portsFor();
    const who = face(0.3);
    const flow = await openEyesFlow(EMPTY, { face: who, from: from() }, ports);
    const photo = made(EMPTY, flow);
    const [step, ...others] = photo.steps;
    expect(others).toEqual([]);
    expect(step).toMatchObject({
      toolId: 'layer:patch',
      values: { asset: 'asset-1', mode: 'patch', mask: 'area' },
    });
    // Both eyes and what is round them, none of the mouth or the brow's top.
    const lies = step.values.lies as Record<string, number>;
    expect(lies.x).toBeGreaterThan(who.box.x - 0.02);
    expect(lies.x + lies.width).toBeLessThan(who.box.x + who.box.width + 0.02);
    expect(lies.y + lies.height).toBeLessThan(0.5 + 0.02);
    expect(asked).toMatchObject([{ laid: 2 }]);
    // The other picture has twice the pixels of the face: as many are read.
    expect(asked[0].theirs.width / asked[0].own.width).toBeCloseTo(2, 0);
    expect(openedEyesStep(photo, who, FRAME)?.id).toBe(step.id);
    expect(openedEyesStep(photo, face(0.75), FRAME)).toBeUndefined();
  });

  it('of another picture take their place; another face has its own', async () => {
    const { ports } = portsFor();
    const put = async (photo: PhotoDocument, x: number) =>
      made(
        photo,
        await openEyesFlow(photo, { face: face(x), from: from() }, ports),
      );
    const one = await put(EMPTY, 0.3);
    const again = await put(one, 0.3);
    expect(again.steps.map(({ id }) => id)).toEqual([one.steps[0].id]);
    expect(again.steps[0].values.asset).toBe('asset-2');
    const two = await put(again, 0.75);
    expect(two.steps).toHaveLength(2);
    expect(openedEyesStep(two, face(0.3), FRAME)?.id).toBe(one.steps[0].id);
  });

  it('one alone, and none where they would come from outside the other picture', async () => {
    const { ports, asked } = portsFor();
    const who = face(0.3);
    made(
      EMPTY,
      await openEyesFlow(
        EMPTY,
        { face: who, from: from(), sides: ['right'] },
        ports,
      ),
    );
    expect(asked).toMatchObject([{ laid: 1 }]);
    const gone = await openEyesFlow(
      EMPTY,
      { face: who, from: from(faceAt(1.6, 0.4, 0.2)) },
      ports,
    );
    expect(gone).toEqual({ problem: 'no-eyes' });
  });

  it('leave a locked layer as it is', async () => {
    const { ports } = portsFor();
    const who = { face: face(0.3), from: from() };
    const photo = made(EMPTY, await openEyesFlow(EMPTY, who, ports));
    const locked = after(photo, lockLayers(photo, [photo.steps[0].id], true));
    expect(await openEyesFlow(locked, who, ports)).toEqual({
      problem: 'nothing',
    });
  });
});
