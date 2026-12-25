import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaintedEdge } from '../../../src/render/protocol';
import type { EdgeView, MaskLevels } from '../../../src/selection/edge';
import {
  type EdgeLook,
  pictureFor,
  type SeenAt,
  seenAt,
} from '../../../src/selection/edging/seen-at';
import type {
  SelectionWorkerMessage,
  SelectionWorkerRequest,
} from '../../../src/selection-worker/protocol';
import { serveSelections } from '../../../src/selection-worker/serve';
import { HAIR, hair, hairAlpha, inCells } from './scenes';

const { width: W, height: H } = HAIR;
const SIZE = { width: W, height: H };
const scene = hair('dark');
const first = new Uint8Array(inCells(hairAlpha(), W, H));

const VIEW: EdgeView = {
  width: 300,
  height: 200,
  left: -400,
  top: -150,
  scaleX: 1,
  scaleY: 1,
  line: 2,
};
const lookOf = (radius: number): EdgeLook => ({
  specks: 0,
  even: 6,
  radius,
  contrast: 0,
  move: 2,
  strokes: [],
  feather: 0,
  invert: false,
});

const kept = (): PaintedEdge => ({
  name: 'one',
  first,
  tiles: new Map(),
  names: new Map(),
  laid: 0,
  at: { x: 0, y: 0 },
  ...SIZE,
});

/** A worker with an edge kept, and what it said, by the number asked with. */
function worker() {
  const said = new Map<number, SelectionWorkerMessage & { type: 'reply' }>();
  const order: number[] = [];
  const ask = serveSelections(
    (message) => {
      if (message.type !== 'reply') return;
      said.set(message.id, message);
      order.push(message.id);
    },
    {
      mask: () => Promise.reject(new Error('none')),
      edge: () => Promise.reject(new Error('none')),
      kept: () => 0,
    },
    // The bitmap is where its part is from.
    (bitmap) => {
      const { box } = (bitmap as unknown as { at: SeenAt }).at;
      const data = new Uint8ClampedArray(box.width * box.height * 4);
      for (let y = 0; y < box.height; y++) {
        const from = ((y + box.y) * W + box.x) * 4;
        data.set(
          scene.pixels.subarray(from, from + box.width * 4),
          y * box.width * 4,
        );
      }
      return { width: box.width, height: box.height, data };
    },
  );
  ask({ type: 'edge-keep', id: 1, edge: 7, said: kept() });
  const at = pictureFor(SIZE, seenAt(SIZE, VIEW, 0), lookOf(20)) as SeenAt;
  const bitmap = { at, close: () => undefined } as unknown as ImageBitmap;
  ask({ type: 'edge-picture', edge: 7, at, bitmap });
  const line = (id: number, radius: number, rested = false) =>
    ask({
      type: 'edge-line',
      id,
      edge: 7,
      shown: { kind: 'look', look: lookOf(radius) },
      view: VIEW,
      rested,
    } satisfies SelectionWorkerRequest);
  const answered = async (id: number) => {
    await vi.waitFor(() => expect(said.has(id)).toBe(true), 5000);
    return said.get(id) as SelectionWorkerMessage & { type: 'reply' };
  };
  return { ask, line, answered, order, said };
}

/** Each step takes long enough for a breath after it. */
const slowly = () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => {
    now += 20;
    return now;
  });
};

afterEach(() => vi.restoreAllMocks());

describe('an edge worked out in pieces while the hand rests', () => {
  it('comes to what it does at once', async () => {
    const { line, answered } = worker();
    line(2, 20);
    const once = (await answered(2)).value as MaskLevels;
    slowly();
    const other = worker();
    other.line(2, 20, true);
    expect(other.said.has(2)).toBe(false);
    expect((await other.answered(2)).value).toEqual(once);
  });

  it('is given up as the hand goes on, and what that asks for comes next', async () => {
    slowly();
    const { ask, line, answered, order } = worker();
    line(2, 20, true);
    ask({ type: 'edge-leave', id: 2 });
    line(3, 12);
    expect((await answered(2)).error).toBeTruthy();
    const given = (await answered(3)).value;
    expect(order).toEqual([1, 2, 3]);
    const other = worker();
    other.line(3, 12);
    expect(given).toEqual((await other.answered(3)).value);
  });

  it('is of what it was asked on: what changes that waits', async () => {
    const { line, answered } = worker();
    line(2, 20);
    const once = (await answered(2)).value;
    slowly();
    const other = worker();
    other.line(2, 20, true);
    other.ask({
      type: 'edge-keep',
      id: 3,
      edge: 7,
      said: { ...kept(), name: 'none of it', first: new Uint8Array(W * H) },
    });
    other.line(4, 20);
    expect((await other.answered(2)).value).toEqual(once);
    const after = (await other.answered(4)).value as MaskLevels;
    expect(after.bounds).toBeNull();
    expect(other.order).toEqual([1, 2, 3, 4]);
  });
});
