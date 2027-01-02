import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { computeBoard } from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import { NO_SETTINGS, type Work } from '../../src/render/state';

/*
 * What is only laid over what is there is drawn on one canvas with the
 * others beside it (docs/build/items/N-06.md): a blend of thirty steps is
 * not thirty canvases of 24 MP, each laid over the last.
 */

class StandInBitmap {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {}
}

let canvases = 0;
/** A paint no canvas takes. */
let refused: string | null = null;
/** What was filled, by which canvas, in order. */
let filled: { canvas: number; paint: unknown }[] = [];

beforeEach(() => {
  canvases = 0;
  filled = [];
  refused = null;
  vi.stubGlobal('ImageBitmap', StandInBitmap);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      readonly id = ++canvases;
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext() {
        const set: Record<string, unknown> = {
          getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
        };
        return new Proxy(set, {
          get: (_, key) =>
            key === 'canvas'
              ? this
              : key === 'fill'
                ? () => {
                    if (set.fillStyle === refused) throw new Error('refused');
                    filled.push({ canvas: this.id, paint: set.fillStyle });
                  }
                : (set[String(key)] ?? (() => {})),
        });
      }
      transferToImageBitmap = () => new StandInBitmap(this.width, this.height);
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const shape = (fill: string, props: object = {}): StepJob => ({
  id: fill,
  enabled: true,
  board: 'card',
  layers: [
    {
      id: `${fill}-layer`,
      kind: 'shape',
      props: { shape: 'ellipse', fill, strokeWidth: 0, ...props },
    },
  ],
});
const board: StepJob = {
  id: 'own',
  enabled: true,
  board: 'card',
  layers: [{ id: 'own-layer', kind: 'board', props: {} }],
};

async function drawn(steps: StepJob[]) {
  const failed: string[] = [];
  const work: Work = {
    live: () => true,
    status: () => {},
    failed: (id) => failed.push(id),
  };
  const bitmap = new StandInBitmap(40, 40) as unknown as ImageBitmap;
  await computeBoard(
    { bitmap, settings: NO_SETTINGS },
    [board, ...steps],
    work,
    1,
  );
  return { canvases, failed, filled };
}
const many = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    shape(`#0000${(i + 16).toString(16)}`),
  );

describe('things that only lie over each other', () => {
  it('are drawn on one canvas, however many, in their order', async () => {
    const few = (await drawn(many(2))).canvases;
    canvases = 0;
    filled = [];
    const all = await drawn(many(30));
    expect(all.canvases).toBe(few);
    expect(new Set(all.filled.map(({ canvas }) => canvas)).size).toBe(1);
    expect(all.filled.map(({ paint }) => paint)).toEqual(
      many(30).map(({ id }) => id),
    );
  });

  it.each([
    ['half there', { opacity: 50 }],
    ['blended', { blend: 'multiply' }],
    [
      'with an appearance',
      { appearance: [{ type: 'fill', color: '#ff0000' }] },
    ],
  ])('but one %s is by itself between them', async (_, props) => {
    const { filled: all } = await drawn([
      ...many(2),
      shape('#ff0000', props),
      shape('#00ff00'),
      shape('#00ff80'),
    ]);
    const on = (paint: string) =>
      all.find((each) => each.paint === paint)?.canvas;
    expect(on('#000010')).toBe(on('#000011'));
    expect(on('#00ff00')).toBe(on('#00ff80'));
    expect(new Set([on('#000010'), on('#ff0000'), on('#00ff00')]).size).toBe(3);
  });

  it('are drawn one by one when one of them can’t be, which says so', async () => {
    refused = '#ff0000';
    const { failed, filled: all } = await drawn([
      ...many(2),
      shape('#ff0000'),
      shape('#00ff00'),
    ]);
    expect(failed).toEqual(['#ff0000']);
    const last = all.slice(-3);
    expect(last.map(({ paint }) => paint)).toEqual([
      '#000010',
      '#000011',
      '#00ff00',
    ]);
    expect(new Set(last.map(({ canvas }) => canvas)).size).toBe(3);
  });
});
