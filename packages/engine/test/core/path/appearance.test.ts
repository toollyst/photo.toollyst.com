import { describe, expect, it } from 'vitest';
import { pdfBlend, svgBlend } from '../../../src/core/color/blend-modes';
import {
  appearanceFill,
  appearanceStack,
  ENTRY_DEFAULTS,
  normalizeAppearance,
  resolveEntry,
  scaleAppearance,
} from '../../../src/core/path/appearance';

describe('appearance entries', () => {
  it('keeps only what differs from the defaults', () => {
    expect(
      normalizeAppearance([
        { type: 'stroke', width: 3, color: '#FF0000', cap: 'round' },
        { type: 'fill', paint: 'linear', width: 9, dash: 'dashed' },
      ]),
    ).toEqual([
      { type: 'stroke', width: 3, color: '#ff0000' },
      // A fill's stroke values mean nothing: left out.
      { type: 'fill', paint: 'linear' },
    ]);
  });

  it('drops what is not an entry, keeps values in range', () => {
    const kept = normalizeAppearance([
      null,
      { type: 'glow' },
      'fill',
      {
        type: 'stroke',
        opacity: 180,
        width: -2,
        blend: 'nonsense',
        color: 'red',
        dashes: [1, 2, 3, 4, 5, 6, 7, 8],
        // Past the most (MAX_APPEARANCE_LENGTH, RT-180b).
        x: -5_000_000,
      },
    ]);
    expect(kept).toEqual([
      { type: 'stroke', width: 0, dashes: [1, 2, 3, 4, 5, 6], x: -1_000_000 },
    ]);
    expect(resolveEntry(kept[0])).toMatchObject({
      opacity: 100,
      blend: 'source-over',
      color: '#000000',
    });
  });

  it('keeps every entry given (Illustrator: no limit; was 20)', () => {
    const many = Array.from({ length: 200 }, () => ({ type: 'fill' }));
    expect(normalizeAppearance(many)).toHaveLength(200);
  });

  it('resolves every value from the defaults', () => {
    expect(resolveEntry({ type: 'fill' })).toEqual({
      type: 'fill',
      ...ENTRY_DEFAULTS,
    });
  });

  it('stacks the list top last, behind ones under the object’s own', () => {
    const { under, over } = appearanceStack([
      { type: 'stroke', color: '#000001' },
      { type: 'fill', color: '#000002', behind: true },
      { type: 'stroke', color: '#000003' },
      { type: 'stroke', color: '#000004', hidden: true },
      { type: 'fill', color: '#000005', behind: true },
    ]);
    expect(under.map((entry) => entry.color)).toEqual(['#000005', '#000002']);
    expect(over.map((entry) => entry.color)).toEqual(['#000003', '#000001']);
  });

  it('scales its lengths', () => {
    expect(
      scaleAppearance(
        [{ type: 'stroke', width: 2, dashes: [1, 2], x: 4, y: -3 }],
        0.5,
      ),
    ).toEqual([{ type: 'stroke', dashes: [0.5, 1], x: 2, y: -1.5 }]);
  });

  it('keeps its own effects, scaled with the rest', () => {
    const [kept] = normalizeAppearance([
      { type: 'fill', effects: [{ type: 'offset', amount: 4 }, { type: 'x' }] },
    ]);
    expect(kept.effects).toMatchObject([{ type: 'offset', amount: 4 }]);
    const [half] = scaleAppearance([kept], 0.5);
    expect(half.effects).toMatchObject([{ type: 'offset', amount: 2 }]);
    expect(normalizeAppearance([{ type: 'fill', effects: [] }])).toEqual([
      { type: 'fill' },
    ]);
  });

  it('paints a gradient across the object’s box, wherever its middle is', () => {
    const entry = resolveEntry({
      type: 'fill',
      paint: 'radial',
      color: '#ff0000',
      end: 'transparent',
    });
    if (!entry) throw new Error('no entry');
    expect(appearanceFill(entry, 40, 20, 5, -5)).toEqual({
      type: 'radial',
      stops: [
        { at: 0, color: '#ff0000' },
        { at: 1, color: 'transparent' },
      ],
      rx: 20,
      ry: 10,
      cx: 5,
      cy: -5,
    });
    const linear = appearanceFill(
      { ...entry, paint: 'linear', angle: 0 },
      40,
      20,
      5,
      0,
    );
    expect(linear).toMatchObject({ x1: -15, x2: 25, y1: 0, y2: 0 });
    expect(
      appearanceFill({ ...entry, paint: 'color', color: 'transparent' }, 1, 1),
    ).toEqual({
      type: 'none',
    });
  });
});

describe('blend mode names', () => {
  it('says the canvas’s modes as SVG and PDF do', () => {
    expect(svgBlend('source-over')).toBe('normal');
    expect(svgBlend('color-dodge')).toBe('color-dodge');
    expect(pdfBlend('source-over')).toBe('Normal');
    expect(pdfBlend('color-dodge')).toBe('ColorDodge');
    expect(pdfBlend('soft-light')).toBe('SoftLight');
    expect(pdfBlend('luminosity')).toBe('Luminosity');
  });
});
