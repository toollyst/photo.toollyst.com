import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDENTITY_AFFINE } from '../../src/core/place/affine';
import { drawMarks } from '../../src/layers/paint-ops';
import type { VectorMark, VectorTracer } from '../../src/layers/vector';
import type {
  CoverCanvas,
  DrawPaint,
  DrawSink,
} from '../../src/render/drawing';

/*
 * What `drawMarks` says to a sink for a mark's fill and outline: the
 * canvas calls each coverage is drawn with, recorded (the canvas itself
 * is the browser's; the bench and the G3 test draw them for real).
 */

/** A canvas context that only records what it is told. */
function recorder(calls: string[]) {
  return new Proxy(
    {},
    {
      get(_, key) {
        if (key === 'canvas') return { width: 64, height: 64 };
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
  ) as OffscreenCanvasRenderingContext2D;
}

/** A coverage canvas that hands out recorders: each coverage is its calls. */
const cover = {
  draw(_box: unknown, _transform: unknown, draw: (ctx: never) => void) {
    const calls: string[] = [];
    draw(recorder(calls) as never);
    return { canvas: calls, x: 0, y: 0, width: 1, height: 1 };
  },
} as unknown as CoverCanvas;

/** What a sink was told, in order: each coverage as the calls that drew it. */
function told(marks: VectorMark[]) {
  const said: (string | string[])[] = [];
  const sink = {
    paint: (drawn: { canvas: string[] }) =>
      said.push(['paint', ...drawn.canvas]),
    erase: (drawn: { canvas: string[] }) =>
      said.push(['erase', ...drawn.canvas]),
    group: (opacity: number, blend: string, draw: () => void) => {
      said.push(`group ${opacity} ${blend}`);
      draw();
      said.push('end');
    },
  } as unknown as DrawSink;
  drawMarks(sink, cover, marks, IDENTITY_AFFINE);
  return said;
}

const square = (to: VectorTracer) => {
  to.moveTo(0, 0);
  to.lineTo(10, 0);
  to.lineTo(10, 10);
  to.lineTo(0, 10);
  to.closePath();
};

describe('drawMarks', () => {
  it('draws an outline inside a fill with it, its band whole, then the shape kept', () => {
    // Laid on one after the other, the fill's part of an edge pixel would
    // show past the outline's part of it there (the 8-bit engine's canvas
    // keeps the outline alone at the edge, as the shape covers it).
    const said = told([
      {
        trace: square,
        fill: { type: 'color', color: '#202020' },
        stroke: { color: '#00a060', width: 4, align: 'inside' },
      },
    ]);
    expect(said[0]).toBe('group 1 source-over');
    expect(said.at(-1)).toBe('end');
    const [fill, outline, outside] = said.slice(1, -1) as string[][];
    expect(fill[0]).toBe('paint');
    expect(fill).toContain('fill(nonzero)');
    expect(outline[0]).toBe('paint');
    expect(outline).toContain('stroke()');
    expect(outline).toContain('lineWidth=8');
    // Not cut to the shape: what is past the edge is taken away after.
    expect(outline).not.toContain('clip(nonzero)');
    expect(outside[0]).toBe('erase');
    expect(outside).toContain('fillRect()');
    expect(outside).toContain('globalCompositeOperation=destination-out');
    expect(outside.at(-1)).toBe('fill(nonzero)');
  });

  it('cuts an outline inside to the shape when there is no fill under it', () => {
    const said = told([
      {
        trace: square,
        fill: { type: 'none' },
        stroke: { color: '#00a060', width: 4, align: 'inside' },
      },
    ]);
    expect(said).toHaveLength(1);
    const [outline] = said as string[][];
    expect(outline).toContain('lineWidth=8');
    // Cut by how much of each pixel the shape covers, never clipped: a
    // canvas drawn on the CPU clips a path's edge hard.
    expect(outline).not.toContain('clip(nonzero)');
    expect(outline.slice(-2)).toEqual([
      'globalCompositeOperation=destination-in',
      'fill(nonzero)',
    ]);
  });

  it('lays a fill and an outline over its edge one after the other', () => {
    const said = told([
      {
        trace: square,
        fill: { type: 'color', color: '#202020' },
        stroke: { color: '#00a060', width: 4 },
      },
    ]);
    expect(said.map((each) => each[0])).toEqual(['paint', 'paint']);
  });

  it('says a 3D object’s faces together where the sink takes them so, and what is on them after', () => {
    const loop = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    const face = (color: string): VectorMark => ({
      trace: square,
      fill: { type: 'color', color },
      fillRule: 'evenodd',
      stroke: { color, width: 0.5, join: 'round' },
      face: [loop],
    });
    const artwork: VectorMark = {
      trace: square,
      fill: { type: 'color', color: '#ffffff' },
      clip: square,
    };
    const marks = [face('#102030'), face('#405060'), artwork];
    const said = (together: boolean) => {
      const out: unknown[] = [];
      const sink = {
        faces: (faces: unknown) => {
          if (together) out.push(faces);
          return together;
        },
        paint: (drawn: { canvas: string[] }) => out.push(drawn.canvas),
      } as unknown as DrawSink;
      drawMarks(sink, cover, marks, IDENTITY_AFFINE);
      return out;
    };
    const [faces, ...rest] = said(true);
    expect(faces).toEqual([
      { loops: [loop], color: '#102030', hair: 0.5 },
      { loops: [loop], color: '#405060', hair: 0.5 },
    ]);
    expect(rest).toHaveLength(1);
    // One by one: each its fill and its hair.
    expect(said(false)).toHaveLength(5);
    expect(said(false).at(-1)).toEqual(rest[0]);
  });

  it('draws a picture kept inside an outline on the part that outline is on alone', () => {
    const boxes: unknown[] = [];
    const taken = {
      draw: (box: unknown) => {
        boxes.push(box);
        return null;
      },
    } as unknown as CoverCanvas;
    const picture: VectorMark = {
      trace: () => {},
      fill: { type: 'none' },
      painted: {
        type: 'picture',
        picture: {} as ImageBitmap,
        places: [],
        colorize: 'none',
        stroke: '#000000',
      },
    };
    const marks = [picture, { ...picture, clip: square }];
    drawMarks({} as DrawSink, taken, marks, IDENTITY_AFFINE);
    expect(boxes).toEqual([null, { x: -2, y: -2, width: 14, height: 14 }]);
  });

  it('draws copies of a picture moved whole on the part they land on alone', () => {
    const boxes: unknown[] = [];
    const taken = {
      draw: (box: unknown) => {
        boxes.push(box);
        return null;
      },
    } as unknown as CoverCanvas;
    type Map = (u: number, v: number) => { x: number; y: number };
    const copies = (...places: { map: Map; rigid: boolean }[]): VectorMark => ({
      trace: () => {},
      fill: { type: 'none' },
      painted: {
        type: 'picture',
        picture: {} as ImageBitmap,
        places,
        colorize: 'none',
        stroke: '#000000',
      },
    });
    // Slanted, so its fourth corner reaches furthest: (0, 0), (20, 0),
    // (10, 10) and (30, 10).
    const slanted: Map = (u, v) => ({
      x: 20 * u + 10 * (v + 0.5),
      y: 10 * (v + 0.5),
    });
    const far: Map = (u, v) => ({ x: 100 + 4 * u, y: 50 + 4 * v });
    const marks = [
      copies({ map: slanted, rigid: true }),
      copies({ map: slanted, rigid: true }, { map: far, rigid: true }),
      // Bent, its corners do not say how far it reaches.
      copies({ map: slanted, rigid: true }, { map: far, rigid: false }),
    ];
    drawMarks({} as DrawSink, taken, marks, [2, 0, 0, 1, 5, 7]);
    expect(boxes).toEqual([
      { x: 3, y: 5, width: 64, height: 14 },
      { x: 3, y: 5, width: 212, height: 56 },
      null,
    ]);
  });

  describe('with a picture bent on a 3D front', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('paints it inside the front through its map, and leaves a brush its own', () => {
      class OffscreenCanvas {}
      vi.stubGlobal('OffscreenCanvas', OffscreenCanvas);
      const picture = new OffscreenCanvas() as unknown as ImageBitmap;
      const art = {
        type: 'picture' as const,
        picture,
        places: [
          { map: (u: number, v: number) => ({ x: u, y: v }), rigid: false },
        ],
        colorize: 'none' as const,
        stroke: '#000000',
      };
      const said: [string, string[], DrawPaint?][] = [];
      const sink = {
        paint: ({ canvas }: { canvas: string[] }, paint: DrawPaint) =>
          said.push(['paint', canvas, paint]),
        picture: ({ canvas }: { canvas: string[] }) =>
          said.push(['picture', canvas]),
      } as unknown as DrawSink;
      const mark = (painted: typeof art, clip = true): VectorMark => ({
        trace: () => {},
        fill: { type: 'none' },
        painted,
        clip: clip ? square : undefined,
      });
      drawMarks(sink, cover, [mark(art)], [2, 0, 0, 3, 10, 20]);
      const [[how, coverage, paint]] = said.splice(0);
      expect(how).toBe('paint');
      // Its front's own coverage: filled, never clipped.
      expect(coverage.at(-1)).toBe('fill(evenodd)');
      expect(paint).toMatchObject({ type: 'bent', picture, least: 8 });
      if (paint?.type !== 'bent') throw new Error('Not bent.');
      // Half its height past the middle line, through the drawing's place.
      expect(paint.map(1, 1)).toEqual([12, 21.5]);
      // A brush's: many copies, or along no front.
      drawMarks(
        sink,
        cover,
        [mark({ ...art, places: [] }), mark({ ...art, places: [] }, false)],
        IDENTITY_AFFINE,
      );
      expect(said.map(([each]) => each)).toEqual(['picture', 'picture']);
    });
  });
});
