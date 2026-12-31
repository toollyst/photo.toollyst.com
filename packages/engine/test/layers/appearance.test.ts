import { describe, expect, it } from 'vitest';
import { pathExtent } from '../../src/core/path/vector-path';
import { getLayerSpec } from '../../src/layers';
import {
  appearanceHasEffects,
  appearancePaints,
} from '../../src/layers/appearance';
import { layerSchema } from '../../src/layers/define';
import { PathRecorder } from '../../src/layers/shape/to-path';
import type { TextOutline } from '../../src/layers/text/outline';
import { hasFeatures } from '../../src/layers/text/outline-fonts';
import { textVector } from '../../src/layers/text/vector';
import { markRuns } from '../../src/layers/vector';
import { normalizeProps } from '../../src/schema';

const IMAGE = { width: 200, height: 100 };

/** A layer's marks, its props filled in. */
function marksOf(kind: string, raw: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) throw new Error(`${kind} is not vectors`);
  const props = normalizeProps(layerSchema(spec), raw);
  return spec.vector.draw(props, IMAGE).marks;
}

const BOX = {
  shape: 'rect',
  placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  fill: '#ffffff',
};

describe('an appearance on a shape', () => {
  it('draws nothing more without one', () => {
    expect(marksOf('shape', BOX)).toHaveLength(1);
  });

  it('draws its entries under and over the shape’s own fill', () => {
    const marks = marksOf('shape', {
      ...BOX,
      appearance: [
        { type: 'stroke', color: '#ff0000', width: 4, opacity: 50 },
        { type: 'fill', color: '#0000ff', behind: true, x: 2, y: 1 },
      ],
    });
    expect(marks).toHaveLength(3);
    const [under, own, over] = marks;
    expect(under.fill).toEqual({ type: 'color', color: '#0000ff' });
    // 2% and 1% of the shorter side (100 px), along the box's axes.
    expect(under.mix).toMatchObject({ opacity: 1, dx: 2, dy: 1 });
    expect(own.fill).toEqual({ type: 'color', color: '#ffffff' });
    expect(own.mix).toBeUndefined();
    expect(over.stroke).toMatchObject({ color: '#ff0000', width: 4 });
    expect(over.mix).toMatchObject({ opacity: 0.5, blend: 'source-over' });
  });

  it('paints an outline with a gradient across the box', () => {
    const [mark] = marksOf('shape', {
      ...BOX,
      fill: 'transparent',
      appearance: [
        {
          type: 'stroke',
          paint: 'linear',
          angle: 0,
          color: '#ff0000',
          end: '#0000ff',
          width: 2,
          align: 'inside',
          dash: 'custom',
          dashes: [3, 1],
          cap: 'butt',
          join: 'bevel',
        },
      ],
    }).slice(-1);
    expect(mark.stroke).toMatchObject({
      width: 2,
      align: 'inside',
      dashes: [3, 1],
      join: 'bevel',
      gradient: { type: 'linear', x1: -50, x2: 50 },
    });
    expect(mark.stroke?.cap).toBeUndefined();
  });

  it('keeps one entry’s marks together, a width that changes as its outline', () => {
    const marks = marksOf('shape', {
      ...BOX,
      appearance: [
        {
          type: 'stroke',
          width: 3,
          profile: 'lens',
          blend: 'multiply',
        },
      ],
    });
    const over = marks.slice(1);
    // The outline is a filled mark; the mark it is drawn along too.
    expect(over.some((mark) => mark.outline)).toBe(true);
    const runs = markRuns(marks);
    expect(runs).toHaveLength(2);
    expect(runs[1].mix?.blend).toBe('multiply');
    expect(runs[1].marks).toEqual(over);
  });

  it('leaves fills off a line, and an empty or hidden entry out', () => {
    const marks = marksOf('shape', {
      shape: 'line',
      strokeWidth: 1,
      appearance: [
        { type: 'fill', color: '#ff0000' },
        { type: 'stroke', width: 0 },
        { type: 'stroke', hidden: true },
        { type: 'stroke', color: 'transparent' },
        { type: 'stroke', width: 2 },
      ],
    });
    expect(marks).toHaveLength(2);
    expect(marks[1].stroke?.width).toBe(2);
  });
});

describe('an appearance entry’s own effects', () => {
  /** The extent of what a mark traces. */
  const extentOf = (mark: { trace: (to: never) => void }) => {
    const recorder = new PathRecorder();
    mark.trace(recorder as never);
    return pathExtent(recorder.subpaths);
  };

  it('change its outline only, after the shape’s own', () => {
    const [own, grown] = marksOf('shape', {
      ...BOX,
      appearance: [
        {
          type: 'stroke',
          color: '#ff0000',
          width: 1,
          effects: [{ type: 'offset', amount: 5 }],
        },
      ],
    });
    // 5% of the shorter side (100 px) out all round; the shape's fill as it was.
    const box = extentOf(own);
    const out = extentOf(grown);
    expect(box.width).toBeCloseTo(100, 0);
    expect(out.width).toBeCloseTo(110, 0);
    expect(out.height).toBeCloseTo(60, 0);
    expect(grown.stroke).toMatchObject({ color: '#ff0000', width: 1 });
  });

  it('make copies of one fill, each drawn on its own, under its mix', () => {
    const marks = marksOf('shape', {
      ...BOX,
      appearance: [
        {
          type: 'fill',
          color: '#0000ff',
          behind: true,
          opacity: 50,
          effects: [{ type: 'transform', moveX: 10, copies: 2 }],
        },
      ],
    });
    expect(marks).toHaveLength(4);
    const copies = marks.slice(0, 3);
    expect(copies.map((mark) => mark.mix?.opacity)).toEqual([0.5, 0.5, 0.5]);
    expect(copies.map((mark) => Math.round(extentOf(mark).x))).toEqual([
      -50, -40, -30,
    ]);
    // In one run, so the copies mix as one entry.
    expect(markRuns(marks)).toHaveLength(2);
  });
});

describe('an appearance on a path', () => {
  it('fills only a closed one, by its rule', () => {
    const marks = marksOf('path', {
      fillRule: 'nonzero',
      appearance: [{ type: 'fill', color: '#00ff00' }],
    });
    expect(marks[1]).toMatchObject({
      fill: { type: 'color', color: '#00ff00' },
      fillRule: 'nonzero',
    });
    const open = marksOf('path', {
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0, in: null, out: null },
            { x: 1, y: 1, in: null, out: null },
          ],
        },
      ],
      strokeWidth: 1,
      appearance: [{ type: 'fill', color: '#00ff00' }],
    });
    expect(open).toHaveLength(1);
  });
});

describe('an appearance on text, as the canvas paints it', () => {
  it('strokes over the edge in font sizes, one width all along', () => {
    const { under, over } = appearancePaints(
      [
        { type: 'stroke', width: 10, align: 'outside', profile: 'lens' },
        { type: 'fill', paint: 'radial', behind: true },
      ],
      0.5,
      { width: 40, height: 20, cx: 10, cy: 0 },
    );
    expect(over[0].stroke).toMatchObject({ width: 5 });
    expect(over[0].stroke?.align).toBeUndefined();
    expect(under[0].fill).toMatchObject({ type: 'radial', cx: 10, rx: 20 });
  });
});

describe('an appearance entry’s own effects on text', () => {
  // One letter: a 20 px square about the middle, at a 20 px font.
  const OUTLINE: TextOutline = {
    cx: 100,
    cy: 50,
    angle: 0,
    px: 20,
    path: [
      {
        closed: true,
        points: [
          { x: -10, y: -10 },
          { x: 10, y: -10 },
          { x: 10, y: 10 },
          { x: -10, y: 10 },
        ],
      },
    ],
    background: null,
  };
  const APPEARANCE = [
    {
      type: 'stroke',
      color: '#ff0000',
      width: 5,
      effects: [{ type: 'offset', amount: 25 }],
    },
  ];

  it('change the letters’ outline under it only, in font sizes', () => {
    const spec = getLayerSpec('text');
    if (!spec) throw new Error('no text');
    const props = normalizeProps(layerSchema(spec), {
      text: 'A',
      font: 'g:Inter',
      appearance: APPEARANCE,
    });
    const marks = textVector.draw(props, IMAGE, OUTLINE).marks;
    const grown = marks.find((mark) => mark.stroke?.color === '#ff0000');
    if (!grown) throw new Error('no entry');
    const recorder = new PathRecorder();
    grown.trace(recorder);
    // 25% of the 20 px font out all round: 5 px a side.
    expect(pathExtent(recorder.subpaths).width).toBeCloseTo(30, 0);
    // The letters themselves as they were.
    const letters = marks.find((mark) => mark.fill.type === 'color');
    const recorded = new PathRecorder();
    letters?.trace(recorded);
    expect(pathExtent(recorded.subpaths).width).toBeCloseTo(20, 0);
  });

  it('draw the text from its letters’ outlines', () => {
    expect(appearanceHasEffects(APPEARANCE)).toBe(true);
    expect(appearanceHasEffects([{ type: 'stroke', width: 5 }])).toBe(false);
    const text = { text: 'A', font: 'g:Inter' };
    expect(hasFeatures({ ...text, appearance: APPEARANCE })).toBe(true);
    expect(hasFeatures(text)).toBe(false);
  });
});
