import { describe, expect, it } from 'vitest';

import { type FindWay, Magnet } from '../../src/selection/magnet';
import { Wires } from '../../src/selection-worker/wires';

type XY = { x: number; y: number };

const [W, H] = [400, 300];
const middle = { x: 200, y: 150 };
/** The disc's radius: bent, so no one stretch follows it far. */
const R = 90;

/** A dark disc on white, its edge half in between, as `scale` pixels to one. */
function disc() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside = Math.min(
        1,
        Math.max(0, R + 0.5 - Math.hypot(x - middle.x, y - middle.y)),
      );
      const level = 240 - 200 * inside;
      data.set([level, level, level, 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

/** What finds the ways, as the worker does, over the picture itself. */
function finder({ reach = 8, contrast = 10 } = {}) {
  const wires = new Wires(() => disc() as never);
  const most = wires.take(1, { close: () => {} } as ImageBitmap);
  let asked = 0;
  const find: FindWay = async ({ from, to, exact }) => {
    asked++;
    await Promise.resolve();
    return {
      way: wires.find(1, { from, to, exact, reach, contrast, most }),
      reach,
      pixel: 1,
    };
  };
  return { find, asked: () => asked };
}

const idle = () => new Promise((resolve) => setTimeout(resolve, 0));
const onDisc = (turn: number, off = 0): XY => ({
  x: middle.x + (R + off) * Math.cos(turn),
  y: middle.y + (R + off) * Math.sin(turn),
});
const fromEdge = ({ x, y }: XY) =>
  Math.abs(Math.hypot(x - middle.x, y - middle.y) - R);
/** Every place on a line, not only its corners. */
const along = (line: readonly XY[]) =>
  line.slice(1).flatMap((to, i) =>
    Array.from({ length: 8 }, (_, t) => ({
      x: line[i].x + ((to.x - line[i].x) * t) / 8,
      y: line[i].y + ((to.y - line[i].y) * t) / 8,
    })),
  );

function drawing(find: FindWay) {
  const pieces: XY[][] = [];
  let shown: XY[] | null = null;
  const magnet = new Magnet(find, {
    shown: (line) => {
      shown = line;
    },
    settled: (points) => pieces.push(points),
  });
  return { magnet, pieces, shown: () => shown };
}

describe('the magnetic lasso as the hand goes', () => {
  it('puts the first point on the edge near where it is pressed', async () => {
    const { magnet, pieces } = drawing(finder().find);
    magnet.put(onDisc(0.4, 6));
    await idle();
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toHaveLength(1);
    expect(fromEdge(pieces[0][0])).toBeLessThan(1);
  });

  it.each([
    ['slowly', 160, 1],
    ['fast', 24, 4],
    ['in leaps', 9, 9],
  ])(
    'all the way round, %s, never pressed again: the line keeps to the edge',
    async (_, places, atOnce) => {
      const { magnet, pieces } = drawing(finder().find);
      magnet.put(onDisc(0, 4));
      await idle();
      // Off the edge by turns, as a hand is, less than it looks for it.
      const trail = Array.from({ length: places }, (_, i) =>
        onDisc((i / places) * Math.PI * 1.9, 5 * Math.sin(i * 1.7)),
      );
      // A hand's own events lie close together, however seldom it is told.
      const close = trail.flatMap((to, i) => {
        const from = trail[i - 1] ?? to;
        return Array.from({ length: 6 }, (_, t) => ({
          x: from.x + ((to.x - from.x) * (t + 1)) / 6,
          y: from.y + ((to.y - from.y) * (t + 1)) / 6,
        }));
      });
      for (let i = 0; i < close.length; i += atOnce * 6) {
        magnet.move(close.slice(i, i + atOnce * 6));
        await idle();
      }
      magnet.put(close[close.length - 1]);
      await idle();
      const outline = pieces.flat();
      expect(Math.max(...along(outline).map(fromEdge))).toBeLessThan(2);
      // Points of its own on the way, each a stretch to take back.
      expect(pieces.length).toBeGreaterThan(4);
      expect(pieces.length).toBeLessThan(40);
    },
  );

  it('shows the way to the hand, which is what is put once pressed', async () => {
    const { magnet, pieces, shown } = drawing(finder().find);
    magnet.put(onDisc(0));
    await idle();
    magnet.move([onDisc(0.3, 3)]);
    await idle();
    const line = shown();
    expect(line?.length).toBeGreaterThan(2);
    magnet.put(onDisc(0.3, 3));
    await idle();
    expect(pieces).toHaveLength(2);
    expect([pieces[0][0], ...pieces[1]]).toEqual(line);
    expect(shown()).toBeNull();
  });

  it('puts nothing while the hand rests, however often it is looked at', async () => {
    const { find, asked } = finder();
    const { magnet, pieces } = drawing(find);
    magnet.put(onDisc(0));
    await idle();
    for (let i = 0; i < 10; i++) {
      magnet.move([onDisc(0.9)]);
      await idle();
    }
    expect(pieces).toHaveLength(1);
    expect(asked()).toBe(2);
  });

  it('goes on from where Undo left the outline, and forgets what was on its way', async () => {
    const { magnet, pieces, shown } = drawing(finder().find);
    magnet.put(onDisc(0));
    await idle();
    const first = pieces[0][0];
    magnet.put(onDisc(0.3));
    await idle();
    expect(pieces).toHaveLength(2);
    magnet.move([onDisc(0.5)]);
    // Taken back while the next is looked for.
    magnet.startAt(first);
    await idle();
    expect(shown()).toBeNull();
    expect(pieces).toHaveLength(2);
    magnet.move([onDisc(0.2)]);
    await idle();
    expect(shown()?.[0]).toEqual(first);
    // Its own last stretch, said back, stops nothing.
    magnet.startAt({ ...first });
    expect(shown()).not.toBeNull();
  });

  it('ends on the very place asked for, and tells once it has', async () => {
    const { magnet, pieces } = drawing(finder().find);
    magnet.put(onDisc(0));
    magnet.move([onDisc(0.2)]);
    let told = 0;
    const end = { x: Math.round(onDisc(0.4, 5).x), y: 200 };
    magnet.put(end, {
      exact: true,
      put: () => {
        told = pieces.length;
      },
    });
    await idle();
    expect(pieces.at(-1)?.at(-1)).toEqual(end);
    expect(told).toBe(pieces.length);
  });

  it('keeps a point pressed, and the way on from it, while it is being put', async () => {
    const { magnet, pieces, shown } = drawing(finder().find);
    magnet.put(onDisc(0));
    // The hand goes on, off the photo and back, before the first is put.
    magnet.move([onDisc(0.1)]);
    magnet.rest();
    magnet.move([onDisc(0.3)]);
    await idle();
    expect(pieces).toHaveLength(1);
    expect(fromEdge(shown()?.at(-1) ?? middle)).toBeLessThan(1);
    let told = 0;
    magnet.put(onDisc(0.5));
    magnet.after(() => {
      told = pieces.length;
    });
    magnet.rest();
    await idle();
    expect(told).toBe(2);
    expect(shown()).toBeNull();
    magnet.move([onDisc(0.6)]);
    await idle();
    magnet.rest();
    expect(shown()).toBeNull();
  });

  it('without anything to look in goes straight, from press to press', async () => {
    const { magnet, pieces } = drawing(async () => null);
    magnet.put({ x: 10, y: 10 });
    magnet.move([{ x: 30, y: 10 }]);
    magnet.put({ x: 40, y: 50 });
    await idle();
    expect(pieces).toEqual([[{ x: 10, y: 10 }], [{ x: 40, y: 50 }]]);
  });
});
