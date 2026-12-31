import { describe, expect, it } from 'vitest';

import { pathExtent } from '../../src/core/path/vector-path';
import { getLayerSpec } from '../../src/layers';
import { layerSchema } from '../../src/layers/define';
import { graphVector, layoutOf } from '../../src/layers/graph/vector';
import { wordOutlines, wordTop } from '../../src/layers/text/labels';
import type { OutlineFace } from '../../src/layers/text/outline';
import { normalizeProps } from '../../src/schema';
import { svgIds, vectorMarkup } from '../../src/svg/vectors';
import { standInFont } from '../text/stand-in-font';

const FACES: OutlineFace[] = [
  { font: standInFont({ A: 600, B: 400, '1': 500 }), ranges: null },
];
const IMAGE = { width: 1000, height: 500 };

/** A graph's props, every one filled in. */
const graphProps = (raw: Record<string, unknown> = {}) => {
  const spec = getLayerSpec('graph');
  if (!spec) throw new Error('no graph layer');
  return normalizeProps(layerSchema(spec), raw) as Record<string, unknown>;
};

describe('words as outlines', () => {
  it('hang each word from its point by its alignment', () => {
    // At 100 px a letter is its advance wide and 70 px tall on the baseline.
    const [left, middle, right] =
      wordOutlines(FACES, [
        { text: 'AB', x: 0, y: 0, px: 100, align: 'left', valign: 'top' },
        {
          text: 'AB',
          x: 500,
          y: 300,
          px: 100,
          align: 'center',
          valign: 'middle',
        },
        { text: 'A', x: 900, y: 0, px: 100, align: 'right', valign: 'bottom' },
      ]) ?? [];
    // A box from 10 in to the last letter's 10 short of its end (A 60, B 40).
    expect(pathExtent(left).x).toBeCloseTo(10);
    expect(pathExtent(left).x + pathExtent(left).width).toBeCloseTo(90);
    expect(pathExtent(middle).x).toBeCloseTo(500 - 50 + 10);
    expect(pathExtent(right).x + pathExtent(right).width).toBeCloseTo(890);
    // The stand-in's em is 800 up and 200 down: its baseline 80 px from the top.
    const bottom = (path: typeof left) =>
      pathExtent(path).y + pathExtent(path).height;
    expect(bottom(left)).toBeCloseTo(80);
    expect(bottom(middle)).toBeCloseTo(300 - 50 + 80);
    expect(bottom(right)).toBeCloseTo(-100 + 80);
    expect(wordTop({ y: 10, px: 20, valign: 'middle' })).toBe(0);
  });

  it('give up on a letter the font lacks, but not on a space', () => {
    const word = { x: 0, y: 0, px: 10, align: 'left', valign: 'top' } as const;
    expect(wordOutlines(FACES, [{ ...word, text: 'A B' }])).not.toBeNull();
    expect(wordOutlines(FACES, [{ ...word, text: 'A.' }])).toBeNull();
  });
});

describe('a graph as vectors', () => {
  it('is vectors in a Google font, or when it writes no words', () => {
    expect(graphVector.can?.(graphProps())).toBe(true);
    expect(graphVector.can?.(graphProps({ font: 'sans' }))).toBe(false);
    expect(
      graphVector.can?.(
        graphProps({
          font: 'sans',
          labels: false,
          legend: 'none',
          graph: 'pie',
        }),
      ),
    ).toBe(true);
  });

  it('draws a mark per outline of its layout, its words as one more', () => {
    const props = graphProps({ data: ',A\nx,1\ny,2', legend: 'none' });
    const box = { width: 700, height: 350 };
    const layout = layoutOf(props, box);
    const words = layout.labels.map(() => [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    ]);
    const { marks, place } = graphVector.draw(props, IMAGE, { words });
    expect(marks).toHaveLength(layout.items.length + 1);
    expect(marks.at(-1)?.fill).toEqual({ type: 'color', color: '#333333' });
    expect(place?.cx).toBeCloseTo(500);
    expect(place?.cy).toBeCloseTo(250);
    const columns = layout.items.filter((item) => item.role === 'column');
    expect(columns).toHaveLength(2);
  });

  it('writes an SVG of paths, with no picture', () => {
    const props = graphProps({
      data: ',A,B\nx,3,4\ny,5,1',
      labels: false,
      legend: 'none',
      graph: 'pie',
    });
    const svg = vectorMarkup('graph', props, IMAGE, svgIds(), { words: [] });
    expect(svg).toContain('<path');
    expect(svg).not.toContain('<image');
    expect(svg?.match(/<path/g)?.length).toBe(4);
  });
});
