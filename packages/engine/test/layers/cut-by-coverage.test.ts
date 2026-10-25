import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderBorder } from '../../src/layers/border/render';
import { border } from '../../src/layers/border/spec';
import { paintMarks } from '../../src/layers/paint';
import type { VectorMark, VectorTracer } from '../../src/layers/vector';
import { normalizeProps } from '../../src/schema';

/*
 * A canvas drawn on the CPU (a device without a usable GPU, or one read
 * often) clips a path's edge hard: Chromium antialiases a clip only on a
 * GPU canvas. So the 8-bit engine cuts a picture or an outline to a
 * shape by how much of each pixel the shape covers (`destination-in`),
 * as the GPU engine does, never by `clip()`. The canvases here only
 * record what they are told.
 */

/** Every canvas made, as the calls it was told. */
let canvases: string[][] = [];

function recorder(calls: string[], canvas: object) {
  return new Proxy(
    {},
    {
      get(_, key) {
        if (key === 'canvas') return canvas;
        if (key === 'getTransform') return () => ({});
        return (...args: unknown[]) =>
          calls.push(
            `${String(key)}(${args.filter((a) => typeof a === 'string').join(',')})`,
          );
      },
      set(_, key, value) {
        calls.push(`${String(key)}=${value}`);
        return true;
      },
    },
  );
}

class RecordingCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    const calls: string[] = [];
    canvases.push(calls);
    return recorder(calls, this);
  }
}

const real = globalThis.OffscreenCanvas;
beforeEach(() => {
  canvases = [];
  globalThis.OffscreenCanvas = RecordingCanvas as never;
});
afterEach(() => {
  globalThis.OffscreenCanvas = real;
});

const square = (to: VectorTracer) => {
  to.moveTo(0, 0);
  to.lineTo(10, 0);
  to.lineTo(10, 10);
  to.lineTo(0, 10);
  to.closePath();
};

/** The calls of `marks` painted on a recording canvas, every canvas they made. */
function painted(marks: VectorMark[]) {
  const target = new RecordingCanvas(64, 64).getContext();
  paintMarks(target as OffscreenCanvasRenderingContext2D, marks);
  return canvases;
}

describe('the 8-bit engine cuts to a shape by its coverage', () => {
  it('cuts a border’s rounded corners after drawing, never clipping', async () => {
    const props = normalizeProps(border.props, { radius: 10 });
    await renderBorder(
      { width: 200, height: 100 } as ImageBitmap,
      props,
      {} as never,
    );
    const [calls] = canvases;
    expect(calls).not.toContain('clip()');
    expect(calls.slice(-4)).toEqual([
      'globalCompositeOperation=destination-in',
      'beginPath()',
      'roundRect()',
      'fill()',
    ]);
  });

  it('cuts an outline inside a shape after stroking it twice as wide', () => {
    const all = painted([
      {
        trace: square,
        fill: { type: 'none' },
        stroke: { color: '#00a060', width: 4, align: 'inside' },
      },
    ]);
    expect(all.flat()).not.toContain('clip(nonzero)');
    const own = all[1];
    expect(own).toContain('lineWidth=8');
    expect(own.slice(-2)).toEqual([
      'globalCompositeOperation=destination-in',
      'fill(nonzero)',
    ]);
  });

  it('draws a fill with its outline inside as one, the band whole, then the shape kept', () => {
    const all = painted([
      {
        trace: square,
        fill: { type: 'color', color: '#202020' },
        stroke: { color: '#00a060', width: 4, align: 'inside' },
      },
    ]);
    expect(all.flat()).not.toContain('clip(nonzero)');
    const [target, own] = all;
    // The fill and the band (over the edge, twice as wide) on a canvas of
    // their own, cut by the shape's coverage, laid on once.
    expect(own).toContain('fill(nonzero)');
    expect(own).toContain('lineWidth=8');
    expect(own.at(-1)).toBe('fill(nonzero)');
    expect(
      own.indexOf('globalCompositeOperation=destination-in'),
    ).toBeGreaterThan(own.lastIndexOf('stroke()'));
    expect(target.filter((call) => call.startsWith('drawImage'))).toHaveLength(
      1,
    );
    expect(target).not.toContain('fill(nonzero)');
  });
});
