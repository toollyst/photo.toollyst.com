import { describe, expect, it } from 'vitest';

import {
  parseTabStops,
  tabPlace,
  tabStopsText,
} from '../../src/core/text/tab-stops';
import { type Measurer, planText } from '../../src/layers/text/plan';
import {
  isRich,
  layoutRich,
  type RichLayout,
  richText,
  styleMeasures,
} from '../../src/layers/text/rich';

/*
 * Illustrator's tab stops: every letter and space 10 px wide at 20 px
 * text, so a stop at 300% is 60 px along.
 */

const PX = 20;
const measure = (px: number) => ({
  measureText: (text: string) => ({
    width: (Array.from(text).length * px) / 2,
  }),
});

const props = (more: Record<string, unknown>) => ({
  text: '',
  font: 'sans',
  weight: 400,
  size: 10,
  color: '#000000',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
  ...more,
});

function lay(
  more: Record<string, unknown>,
  wrap: number | null = null,
): RichLayout {
  const values = props(more);
  const rich = richText(values);
  if (!rich) throw new Error('no text');
  return layoutRich(
    rich,
    values,
    PX,
    styleMeasures(rich, values, PX, measure),
    wrap,
    'left',
    (_style, size) => size * 0.8,
    null,
  );
}

/** Each piece of a line: its letters and where they start. */
const where = (layout: RichLayout, line = 0) =>
  layout.lines[line].pieces.map((piece) => [
    piece.text,
    layout.lines[line].start + piece.at,
  ]);

describe('tab stops', () => {
  it('reads stops in order, keeping what reads', () => {
    expect(
      parseTabStops(
        '900 right leader .; 300; nonsense; 600 Decimal on ,; -5 center',
      ),
    ).toEqual([
      { at: 0, align: 'center' },
      { at: 300, align: 'left' },
      { at: 600, align: 'decimal', on: ',' },
      { at: 900, align: 'right', leader: '.' },
    ]);
    expect(parseTabStops('')).toEqual([]);
    expect(parseTabStops(42)).toEqual([]);
    // One stop to a place: the later written.
    expect(parseTabStops('300 left; 300 right')).toEqual([
      { at: 300, align: 'right' },
    ]);
    const text = '300 left; 600 decimal on ,; 900 right leader -.';
    expect(tabStopsText(parseTabStops(text))).toBe(text);
  });

  it('places the letters after a tab on its stop', () => {
    const stops = parseTabStops('60 left; 120 right; 180 center; 240 decimal');
    const none = () => 0;
    expect(tabPlace(stops, 10, 30, 20, none).at).toBe(60);
    expect(tabPlace(stops, 60, 30, 20, none).at).toBe(100);
    expect(tabPlace(stops, 130, 30, 20, none).at).toBe(170);
    expect(tabPlace(stops, 200, 30, 40, () => 15).at).toBe(225);
    // Too long for a right stop: they run on from the tab.
    expect(tabPlace(stops, 70, 30, 80, none).at).toBe(70);
    // Past the last stop, the default ones.
    expect(tabPlace(stops, 250, 30, 10, none).at).toBe(270);
    expect(tabPlace([], 0, 30, 10, none).at).toBe(30);
  });

  it('sets text with tabs at its stops', () => {
    expect(isRich(props({ text: 'a\tb' }))).toBe(true);
    const layout = lay({
      text: 'ab\tcd\tef\t1.25',
      tabStops: '300 left; 600 right; 900 decimal',
    });
    expect(where(layout)).toEqual([
      ['ab', 0],
      ['\t', 20],
      ['cd', 60],
      ['\t', 80],
      ['ef', 100],
      ['\t', 120],
      ['1.25', 170],
    ]);
    expect(layout.width).toBe(210);
  });

  it('goes to a stop every three text sizes past the last', () => {
    expect(where(lay({ text: 'a\tb\tc' }))).toEqual([
      ['a', 0],
      ['\t', 10],
      ['b', 60],
      ['\t', 70],
      ['c', 120],
    ]);
  });

  it('fills a tab with its leader', () => {
    const [, tab] = lay({ text: 'a\tb', tabStops: '300 right leader .' })
      .lines[0].pieces;
    expect(tab).toMatchObject({ tab: true, leader: '.', width: 40 });
  });

  it('measures stops from where the indents are, and a paragraph keeps its own', () => {
    const layout = lay({
      text: 'a\tb\nc\td',
      runs: [{ start: 0, end: 1, indentLeft: 100, tabStops: '200 left' }],
    });
    // The first paragraph starts 20 px in; its stop is 40 px from the
    // frame's inside, where the indent is measured from too.
    expect(where(layout, 0)).toEqual([
      ['a', 20],
      ['\t', 30],
      ['b', 40],
    ]);
    // The second has the default stops.
    expect(where(layout, 1)).toEqual([
      ['c', 0],
      ['\t', 10],
      ['d', 60],
    ]);
  });

  it('wraps a line by where its tabs take its words', () => {
    const layout = lay({ text: 'a\tbb cc', tabStops: '300 left' }, 100);
    // "a", then "bb" at 60: "cc" would end at 110, so it goes down.
    expect(layout.lines.map((line) => line.pieces.map((p) => p.text))).toEqual([
      ['a', '\t', 'bb'],
      ['cc'],
    ]);
  });

  it('draws a leader up to the letters after the tab', () => {
    const measurer: Measurer = Object.assign(measure, {
      baseline: (px: number) => px * 0.8,
    });
    const made = planText(
      {
        ...props({ text: 'a\tb', tabStops: '600 left leader .' }),
        position: 'free',
        placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        fit: 'wrap',
        margin: 0,
        outline: 'transparent',
        outlineWidth: 0,
        shadow: false,
        background: 'transparent',
        repeat: false,
      },
      { width: 400, height: 400 },
      measurer,
    );
    const pieces = made?.pieces ?? [];
    const b = pieces.find((piece) => piece.text === 'b');
    const leader = pieces.find((piece) => piece.text.startsWith('.'));
    expect(b).toBeDefined();
    expect(leader).toBeDefined();
    // Size 10 of 400 is 40 px: letters 20 px, the stop 240 px along.
    expect(leader?.text).toBe('.'.repeat(11));
    expect((leader?.x ?? 0) + 11 * 20).toBeCloseTo(b?.x ?? 0, 6);
  });
});
