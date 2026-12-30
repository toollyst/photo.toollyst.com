import {
  BRUSH_BLENDS,
  DUAL_BLENDS,
  normalizeBrush,
  TEXTURE_MODES,
} from '@photo/engine';
import { OUR_BRUSHES } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import { BRUSH_FOLDS, isUsed } from '../src/features/brush-tool/model/values';

const lines = BRUSH_FOLDS.flatMap((fold) => fold.lines);

/** Told elsewhere: the five always there, and what a brush was made for. */
const ELSEWHERE = [
  'opacity',
  'flow',
  // Steady hand, and an agent's way of saying it.
  'smoothing',
  // Both, or either, of the three of its color.
  'colorJitter',
  // A pattern as its paint: the pattern stamp's.
  'pattern',
  'patternColor',
  'patternBackground',
  'patternSize',
  'patternAngle',
  'madeSize',
  'grainWide',
];

describe('what is changed of a brush', () => {
  it('is each thing once', () => {
    const keys = lines.map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is all that our own brushes are made of', () => {
    const keys = new Set<string>([
      ...lines.map(({ key }) => key),
      ...ELSEWHERE,
    ]);
    const other = OUR_BRUSHES.flatMap(({ id, brush }) =>
      Object.keys(brush)
        .filter((key) => !keys.has(key))
        .map((key) => `${id}: ${key}`),
    );
    expect(other).toEqual([]);
  });

  it('goes no further than the engine keeps', () => {
    for (const line of lines) {
      if (line.kind !== 'number') continue;
      for (const value of [line.least, line.most]) {
        const kept = normalizeBrush({
          dual: true,
          texture: 'noise',
          [line.key]: value,
        });
        expect(kept?.[line.key], `${line.key} ${value}`).toBe(value);
      }
    }
  });

  it('names every way of mixing', () => {
    const options = (key: string) =>
      lines.flatMap((line) =>
        line.kind === 'choice' && line.key === key ? [line.options] : [],
      )[0];
    for (const [key, all] of [
      ['blend', BRUSH_BLENDS],
      ['dualBlend', DUAL_BLENDS],
      ['textureMode', TEXTURE_MODES],
    ] as const) {
      const said = options(key);
      expect(said.map(({ value }) => value)).toEqual(all);
      for (const { value, name } of said) expect(name).not.toBe(value);
    }
  });

  it('marks a fold that does something', () => {
    const [tip] = BRUSH_FOLDS;
    expect(isUsed(tip, {})).toBe(false);
    expect(isUsed(tip, { tip: 'made:chalk' })).toBe(true);
  });
});
