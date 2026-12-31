import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pack, unpack } from '../../../src/answer-worker/packed';
import { livePaintGraph } from '../../../src/core/path/live-paint';
import {
  hasLivePaintGraph,
  keyOfDrawing,
  type LivePaintDrawing,
} from '../../../src/layers/live-paint/graph';
import { findFaces } from '../../../src/render/models/faces';

/** A square, another each time it is made. */
let size = 1;
const drawing = (): LivePaintDrawing => {
  size += 0.01;
  return {
    gap: 0,
    path: [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: size, y: 0 },
          { x: size, y: size },
        ],
      },
    ],
  };
};

class Stub {
  static all: Stub[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  asked: LivePaintDrawing | null = null;
  terminate = vi.fn();
  constructor() {
    Stub.all.push(this);
  }
  postMessage({ asked }: { asked: LivePaintDrawing }) {
    this.asked = asked;
  }
  answer() {
    const { path = [], gap = 0 } = this.asked ?? {};
    this.onmessage?.({
      data: { answer: structuredClone(pack(livePaintGraph(path, { gap }))) },
    });
  }
}
const start = () => new Stub() as unknown as Worker;

describe('findFaces', () => {
  beforeEach(() => {
    Stub.all = [];
  });

  it('works a drawing out once for all who ask, and not again', async () => {
    const one = drawing();
    const both = [findFaces(start, one), findFaces(start, { ...one })];
    expect(Stub.all).toHaveLength(1);
    expect(hasLivePaintGraph(one)).toBe(false);
    Stub.all[0].answer();
    await Promise.all(both);
    expect(hasLivePaintGraph(one)).toBe(true);
    expect(Stub.all[0].terminate).toHaveBeenCalled();
    await findFaces(start, one);
    expect(Stub.all).toHaveLength(1);
  });

  it('goes on while one still wants it, and ends once no one does', async () => {
    const one = drawing();
    const [a, b] = [new AbortController(), new AbortController()];
    const first = findFaces(start, one, a.signal);
    const second = findFaces(start, one, b.signal);
    a.abort();
    await expect(first).rejects.toThrow();
    expect(Stub.all[0].terminate).not.toHaveBeenCalled();
    b.abort();
    await expect(second).rejects.toThrow();
    expect(Stub.all[0].terminate).toHaveBeenCalled();
    // Asked for again, it is begun again.
    const again = findFaces(start, one);
    expect(Stub.all).toHaveLength(2);
    Stub.all[1].answer();
    await again;
  });

  it('says when it failed, and can be asked again', async () => {
    const one = drawing();
    const failed = findFaces(start, one);
    Stub.all[0].onerror?.({ message: 'gone' });
    await expect(failed).rejects.toThrow('gone');
    const again = findFaces(start, one);
    expect(Stub.all).toHaveLength(2);
    Stub.all[1].answer();
    await again;
  });
});

describe('pack', () => {
  it('gives the same graph again', () => {
    const { path, gap } = drawing();
    const across = {
      closed: false,
      points: [
        { x: -1, y: 0.2 },
        { x: 3, y: 0.4 },
      ],
    };
    const graph = livePaintGraph([...path, across], { gap });
    expect(graph.faces.length).toBeGreaterThan(1);
    const again = unpack(structuredClone(pack(graph)));
    expect(JSON.parse(JSON.stringify(again))).toEqual(
      JSON.parse(JSON.stringify(graph)),
    );
    // Read once.
    expect(again.faces[0].polygons).toBe(again.faces[0].polygons);
  });
});

describe('keyOfDrawing', () => {
  it('tells drawings that differ in any number, and no others', () => {
    const { path } = drawing();
    const key = keyOfDrawing({ path, gap: 0.01 });
    expect(keyOfDrawing(structuredClone({ path, gap: 0.01 }))).toBe(key);
    const others = [
      { path, gap: 0.02 },
      { path: [{ ...path[0], closed: false }], gap: 0.01 },
      { path: [...path, ...path], gap: 0.01 },
      ...path[0].points.flatMap((point, i) =>
        [
          { x: point.x + 1e-9, y: point.y },
          { x: point.y, y: point.x + 0.5 },
          { ...point, in: { x: 0, y: 0 } },
          { ...point, out: { x: 0, y: 0 } },
        ].map((other) => ({
          gap: 0.01,
          path: [
            {
              ...path[0],
              points: path[0].points.map((each, k) => (k === i ? other : each)),
            },
          ],
        })),
      ),
    ];
    const keys = new Set([key, ...others.map(keyOfDrawing)]);
    expect(keys.size).toBe(others.length + 1);
  });
});
