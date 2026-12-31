import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BrushWorkerRequest } from '../../../src/brush-worker/protocol';
import type { Stroke } from '../../../src/core/types';
import { LiveBrush } from '../../../src/render/strokes/live-brush';

/* A stroke on its way between the window and the brush worker. */

const context = { clearRect: vi.fn(), drawImage: vi.fn() };
class Canvas {
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext = () => context;
}

beforeEach(() => vi.stubGlobal('OffscreenCanvas', Canvas));
afterEach(() => vi.unstubAllGlobals());

const VIEW = {
  photo: { width: 1500, height: 1000 },
  left: -300,
  top: -200,
  width: 800,
  height: 600,
  own: { width: 6000, height: 4000 },
};
const stroke = (count: number): Stroke => ({
  erase: false,
  size: 10,
  points: Array.from({ length: count * 2 }, (_, i) => i / 100),
});

function brush() {
  const told: BrushWorkerRequest[] = [];
  const worker = {
    postMessage: (request: BrushWorkerRequest) => told.push(request),
    terminate: vi.fn(),
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
  };
  const live = new LiveBrush(() => worker as unknown as Worker);
  const answer = (id: number, took = 1, drawn: unknown[] = []) =>
    worker.onmessage?.({ data: { id, drawn, took } });
  return { live, told, worker, answer };
}
const how = { widest: 100, seed: 3, grew: () => {} };

describe('LiveBrush', () => {
  it('has what is seen of the photo painted, on the screen’s own pixels', () => {
    const { live, told } = brush();
    const made = live.begin(VIEW, how);
    expect(told).toEqual([
      {
        type: 'begin',
        id: 1,
        seed: 3,
        size: { width: 1500, height: 1000 },
        within: { x: 300, y: 200, width: 800, height: 600 },
      },
    ]);
    expect(made.box).toEqual({
      x: 0.2,
      y: 0.2,
      width: 800 / 1500,
      height: 0.6,
    });
  });

  it('paints no more pixels than the photo has, and a wide brush as fewer', () => {
    const { live, told } = brush();
    const near = { ...VIEW, photo: { width: 24_000, height: 16_000 } };
    live.begin(near, how);
    live.begin(VIEW, { ...how, widest: 960 });
    expect(told).toMatchObject([
      { size: { width: 6000, height: 4000 } },
      { size: { width: 750, height: 500 } },
    ]);
  });

  it('asks for one step at a time, the last of what came since next', async () => {
    const { live, told, answer } = brush();
    const made = live.begin(VIEW, how);
    for (const count of [1, 2, 3, 4]) made.go(stroke(count));
    const lengths = () =>
      told.flatMap((each) =>
        each.type === 'go' ? [each.stroke.points.length / 2] : [],
      );
    expect(lengths()).toEqual([1]);
    let whole = false;
    const waits = made.whole().then(() => {
      whole = true;
    });
    answer(1);
    expect(lengths()).toEqual([1, 4]);
    await Promise.resolve();
    expect(whole).toBe(false);
    answer(1);
    await waits;
    expect(whole).toBe(true);
    expect(made.end()).toBeNull();
    expect(told.at(-1)).toEqual({ type: 'end', id: 1 });
  });

  it('tells what of it is new, and is cut out where it was painted', () => {
    const { live, answer } = brush();
    const grew = vi.fn();
    const made = live.begin(VIEW, { ...how, grew });
    made.go(stroke(1));
    const picture = { close: vi.fn() };
    const box = { x: 400, y: 300, width: 80, height: 60 };
    answer(1, 1, [{ box, picture }]);
    expect(grew).toHaveBeenCalledOnce();
    expect(picture.close).toHaveBeenCalledOnce();
    const changed = made.takeChanged();
    expect(changed?.x).toBeCloseTo(99 / 800);
    expect(changed?.width).toBeCloseTo(82 / 800);
    expect(made.takeChanged()).toBeNull();
    const end = made.end();
    expect(end?.canvas).toMatchObject({ width: 80, height: 60 });
    expect(end?.box.x).toBeCloseTo(400 / 1500);
    expect(end?.box.height).toBeCloseTo(0.06);
  });

  it('goes by how fast this machine paints: finer or coarser from the next stroke', () => {
    const wide = { ...how, widest: 2000 };
    const sizes = (took: number) => {
      const { live, told, answer } = brush();
      const made = live.begin(VIEW, wide);
      for (let i = 1; i < 12; i++) {
        made.go(stroke(i));
        answer(1, took);
      }
      made.end();
      live.begin(VIEW, wide);
      return told.flatMap((each) =>
        each.type === 'begin' ? [each.size.width] : [],
      );
    };
    expect(sizes(24)).toEqual([360, 180]);
    expect(sizes(1.5)).toEqual([360, 720]);
  });

  it('goes on after the worker stops: what waits is over, the next starts another', async () => {
    const { live, worker } = brush();
    const made = live.begin(VIEW, how);
    made.go(stroke(2));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    worker.onerror?.({ message: 'out of memory' });
    await made.whole();
    expect(warn).toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalled();
    expect(live.begin(VIEW, how)).toBeTruthy();
    warn.mockRestore();
  });
});
