import { describe, expect, it } from 'vitest';

import type { PathData } from '../../src/core/path/vector-path';
import { getLayerSpec } from '../../src/layers';
import {
  type BrushArt,
  brushArtIds,
  brushIsVector,
} from '../../src/layers/brushes';
import { layerSchema } from '../../src/layers/define';
import { layerReads } from '../../src/layers/refs';
import { PathRecorder } from '../../src/layers/shape/to-path';
import type { VectorMark } from '../../src/layers/vector';
import type { StepJob } from '../../src/render/protocol';
import { normalizeProps } from '../../src/schema';
import { vectorArt } from '../../src/vector/drawing';
import { layerBrushPieces } from '../../src/vector/outline-stroke';
import { isVectorArt, vectorPlan } from '../../src/vector/plan';

const IMAGE = { width: 200, height: 100 };

/** A layer's props, every one filled in. */
function propsOf(kind: string, raw: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`no ${kind}`);
  return normalizeProps(layerSchema(spec), raw) as Record<string, unknown>;
}

/** A layer's marks on the picture, its brush's artwork found by `art`. */
function marksOf(
  kind: string,
  raw: Record<string, unknown>,
  art?: (id: string) => BrushArt | null,
) {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) throw new Error(`${kind} is not vectors`);
  return spec.vector.draw(propsOf(kind, raw), IMAGE, undefined, art).marks;
}

function traced(mark: VectorMark): PathData {
  const recorder = new PathRecorder();
  mark.trace(recorder);
  return recorder.subpaths;
}

/** An open path across the picture, outlined 10% of its shorter side. */
const LINE = {
  path: [
    {
      closed: false,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    },
  ],
  placement: { x: 0.1, y: 0.4, width: 0.8, height: 0.2, rotation: 0 },
  strokeWidth: 10,
  stroke: '#ff0000',
};

/** A red square and a blue dot, as a brush's artwork. */
const DOT_JOBS: StepJob[] = [
  {
    id: 'art',
    enabled: true,
    layers: [
      {
        id: 'a',
        kind: 'shape',
        props: {
          shape: 'ellipse',
          fill: '#0000ff',
          placement: { x: 0, y: 0, width: 0.1, height: 0.2, rotation: 0 },
        },
      },
    ],
  },
];

const dot = vectorArt(DOT_JOBS, IMAGE);
const lookup = (id: string) => (id === 'dot' ? dot : null);

describe('a brush on an outline', () => {
  it('draws as it did with none', () => {
    const marks = marksOf('path', LINE);
    expect(marks).toHaveLength(1);
    expect(marks[0].stroke?.width).toBe(10);
  });

  it('draws a calligraphic nib as a filled outline in the outline’s color', () => {
    const marks = marksOf('path', { ...LINE, brushType: 'calligraphic' });
    expect(marks).toHaveLength(2);
    expect(marks[0].stroke).toBeUndefined();
    expect(marks[1].outline).toBe(true);
    expect(marks[1].fill).toEqual({ type: 'color', color: '#ff0000' });
    expect(traced(marks[1]).length).toBeGreaterThan(10);
  });

  it('reads its artwork as vectors, with its paint and box', () => {
    expect(dot?.marks).toHaveLength(1);
    const { x, y, width, height } = dot?.bounds ?? {};
    expect([x, y, width, height].map((n) => Math.round(n ?? -1) + 0)).toEqual([
      0, 0, 20, 20,
    ]);
    expect(isVectorArt(DOT_JOBS)).toBe(true);
  });

  it('scatters copies of its artwork as vectors', () => {
    const raw = { ...LINE, brushType: 'scatter', brushArt: 'dot' };
    const marks = marksOf('path', raw, lookup);
    const copies = marks.filter((mark) => mark.brushed);
    // 160 px of line, a 10 px copy every 10 px.
    expect(copies).toHaveLength(17);
    expect(copies[0].fill).toEqual({ type: 'color', color: '#0000ff' });
    // Recolored as tints of the outline's red.
    const tinted = marksOf('path', { ...raw, brushColorize: 'tints' }, lookup);
    expect(tinted[1].fill).toMatchObject({ type: 'color' });
    expect((tinted[1].fill as { color: string }).color).toMatch(/^#ff/);
  });

  it('bends its artwork along the whole line', () => {
    const marks = marksOf(
      'path',
      { ...LINE, brushType: 'art', brushArt: 'dot' },
      lookup,
    );
    const [art] = marks.filter((mark) => mark.brushed);
    const xs = traced(art).flatMap((subpath) =>
      subpath.points.map((point) => point.x),
    );
    // Around the box's middle: from −80 to 80.
    expect(Math.min(...xs)).toBeCloseTo(-80, 0);
    expect(Math.max(...xs)).toBeCloseTo(80, 0);
  });

  it('draws the outline plain when its artwork is missing', () => {
    const marks = marksOf('path', {
      ...LINE,
      brushType: 'art',
      brushArt: 'gone',
    });
    expect(marks).toHaveLength(1);
    expect(marks[0].stroke?.width).toBe(10);
  });

  it('paints bristles and a picture: only the canvas can', () => {
    const [, bristles] = marksOf('path', { ...LINE, brushType: 'bristle' });
    expect(bristles.painted?.type).toBe('bristles');
    const picture = { width: 10, height: 10 } as BrushArt['picture'];
    const art = () => ({
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      picture,
    });
    const marks = marksOf(
      'path',
      { ...LINE, brushType: 'art', brushArt: 'p' },
      art,
    );
    expect(marks[1].painted?.type).toBe('picture');
  });

  it('says which layers it draws and whether it stays vectors', () => {
    const pattern = propsOf('path', {
      ...LINE,
      brushType: 'pattern',
      brushArt: 'side',
      brushOuterCorner: 'corner',
      brushStartTile: 'side',
    });
    expect(brushArtIds(pattern)).toEqual(['side', 'corner']);
    expect(brushArtIds(propsOf('path', { ...LINE, brushArt: 'x' }))).toEqual(
      [],
    );
    expect(brushIsVector(pattern, () => true)).toBe(true);
    expect(brushIsVector(pattern, (id) => id !== 'corner')).toBe(false);
    expect(
      brushIsVector(
        propsOf('path', { ...LINE, brushType: 'bristle' }),
        () => true,
      ),
    ).toBe(false);
    expect(
      layerReads({
        id: 'a',
        kind: 'path',
        props: { ...pattern, mask: 'layer', maskLayer: 'clip' },
      }),
    ).toEqual(['clip', 'side', 'corner']);
  });
});

describe('a brushed outline in a vector file', () => {
  const job = (props: Record<string, unknown>, clips?: StepJob['clips']) => ({
    id: 'line',
    enabled: true,
    layers: [{ id: 'a', kind: 'path', props }],
    ...(clips ? { clips } : {}),
  });

  it('stays vectors with vector artwork, a picture with anything else', () => {
    const art = { ...LINE, brushType: 'scatter', brushArt: 'dot' };
    expect(vectorPlan([job(art, { dot: DOT_JOBS })]).parts[0].type).toBe(
      'vector',
    );
    const text: StepJob[] = [
      {
        id: 'text',
        enabled: true,
        layers: [{ id: 't', kind: 'text', props: { text: 'Hi' } }],
      },
    ];
    expect(isVectorArt(text)).toBe(false);
    expect(vectorPlan([job(art, { dot: text })]).parts[0].type).toBe('picture');
    expect(
      vectorPlan([job({ ...LINE, brushType: 'bristle' })]).parts[0].type,
    ).toBe('picture');
    expect(
      vectorPlan([job({ ...LINE, brushType: 'calligraphic' })]).parts[0].type,
    ).toBe('vector');
  });

  it('bends artwork painted with a gradient, a pattern or a freeform as a picture', () => {
    const painted = (props: Record<string, unknown>): StepJob[] => [
      {
        ...DOT_JOBS[0],
        layers: [
          {
            ...DOT_JOBS[0].layers[0],
            props: { ...DOT_JOBS[0].layers[0].props, ...props },
          },
        ],
      },
    ];
    for (const fillStyle of ['gradient', 'radial', 'pattern', 'freeform']) {
      const jobs = painted({ fillStyle, fillEnd: '#ffff00' });
      expect(isVectorArt(jobs), fillStyle).toBe(false);
      expect(vectorArt(jobs, IMAGE), fillStyle).toBeNull();
      const art = { ...LINE, brushType: 'art', brushArt: 'dot' };
      expect(vectorPlan([job(art, { dot: jobs })]).parts[0].type).toBe(
        'picture',
      );
    }
    const stroked = painted({
      stroke: '#000000',
      strokeWidth: 2,
      strokeGradient: 'within',
    });
    expect(isVectorArt(stroked)).toBe(false);
    expect(isVectorArt(painted({ fillStyle: 'solid' }))).toBe(true);
  });

  it('bends artwork as vectors when an opaque fill hides what is under it', () => {
    const covered: StepJob[] = [
      {
        id: 'adjust',
        enabled: true,
        layers: [{ id: 'j', kind: 'adjust', props: { exposure: 40 } }],
      },
      {
        id: 'fill',
        enabled: true,
        layers: [{ id: 'f', kind: 'fill', props: { color: '#00ff00' } }],
      },
      DOT_JOBS[0],
    ];
    expect(vectorPlan(covered).covered).toBe(true);
    expect(isVectorArt(covered)).toBe(true);
    // The fill and the dot on it; nothing of the adjustment under them.
    expect(vectorArt(covered, IMAGE)?.marks).toHaveLength(2);
  });
});

describe('a brushed outline expanded', () => {
  it('gives the nib’s outline and every copy, placed on the picture', () => {
    const nib = layerBrushPieces(
      'path',
      { ...LINE, brushType: 'calligraphic' },
      IMAGE,
    );
    expect(nib).toHaveLength(1);
    expect(nib?.[0].fill).toEqual({ type: 'color', color: '#ff0000' });
    const copies = layerBrushPieces(
      'path',
      { ...LINE, brushType: 'scatter', brushArt: 'dot' },
      IMAGE,
      lookup,
    );
    expect(copies).toHaveLength(17);
    // On the picture: the line runs at y = 50 from x = 20 to 180.
    const first = copies?.[0].path[0].points ?? [];
    const ys = first.map((point) => point.y);
    expect(Math.min(...ys)).toBeCloseTo(45, 0);
    expect(Math.max(...ys)).toBeCloseTo(55, 0);
    expect(
      layerBrushPieces('path', { ...LINE, brushType: 'bristle' }, IMAGE),
    ).toBeNull();
    expect(layerBrushPieces('path', LINE, IMAGE)).toBeNull();
  });
});

describe('a symbol set', () => {
  const SET = {
    brushArt: 'dot',
    instances: [
      { x: 0.25, y: 0.5, size: 20, rotation: 0, opacity: 100 },
      {
        x: 0.75,
        y: 0.5,
        size: 40,
        rotation: 0,
        opacity: 50,
        tint: '#ff0000',
        tintAmount: 100,
      },
    ],
  };

  it('draws each copy where it is, its size, see-through and stained', () => {
    const [left, right] = marksOf('symbols', SET, lookup);
    const extent = (mark: VectorMark) => {
      const points = traced(mark).flatMap((part) => part.points);
      const xs = points.map((point) => point.x);
      return {
        mid: (Math.min(...xs) + Math.max(...xs)) / 2,
        wide: Math.max(...xs) - Math.min(...xs),
      };
    };
    // Around the box's (the picture's) middle: 200 × 100.
    expect(extent(left).mid).toBeCloseTo(-50, 0);
    expect(extent(right).mid).toBeCloseTo(50, 0);
    // 20% and 40% of 100 px high, the dot as wide as high.
    expect(extent(left).wide).toBeCloseTo(20, 0);
    expect(extent(right).wide).toBeCloseTo(40, 0);
    expect(left.mix).toBeUndefined();
    expect(right.mix?.opacity).toBeCloseTo(0.5, 6);
    const { color } = right.fill as { color: string };
    expect(color.slice(1, 3) > color.slice(5, 7)).toBe(true);
  });

  it('reads its symbol as a brush its artwork, vectors when it is', () => {
    const props = propsOf('symbols', SET);
    expect(brushArtIds(props)).toEqual(['dot']);
    expect(layerReads({ id: 's', kind: 'symbols', props })).toEqual(['dot']);
    expect(brushIsVector(props, (id) => id === 'dot')).toBe(true);
    expect(marksOf('symbols', SET, () => null)).toEqual([]);
  });
});
