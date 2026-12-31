import { describe, expect, test } from 'vitest';

import {
  addSwatch,
  applySwatch,
  type GradientIn,
  gradientColors,
  type PhotoDocument,
  setGradientColors,
  turnedGradient,
  withGradientColor,
  withoutGradientColor,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const plain = (photo: PhotoDocument, where: GradientIn) =>
  gradientColors(photo, where)?.map(({ at, color }) => `${at} ${color}`);

function graded() {
  const { photo, id } = layered(EMPTY, 'layer:shape', {
    values: {
      fillStyle: 'gradient',
      fill: '#110000',
      fillEnd: '#990000',
      fillStops: [
        { at: 60, color: '#660000' },
        { at: 30, color: '#330000' },
      ],
      appearance: [
        { type: 'fill', paint: 'linear', color: '#001100', end: '#009900' },
      ],
    },
  });
  return { photo, id };
}

describe('the colors of a gradient as a list', () => {
  test('are its start, those between and its end, wherever they are kept', () => {
    const { photo, id } = graded();
    expect(gradientColors(photo, { stepId: id, of: 'fill' })).toEqual([
      { at: 0, color: '#110000', swatch: null, place: 'fill' },
      { at: 60, color: '#660000', swatch: null, place: 'fillStops.0' },
      { at: 30, color: '#330000', swatch: null, place: 'fillStops.1' },
      { at: 100, color: '#990000', swatch: null, place: 'fillEnd' },
    ]);
    expect(plain(photo, { stepId: id, of: 0 })).toEqual([
      '0 #001100',
      '100 #009900',
    ]);
    const layer = layered(photo, 'layer:gradient');
    expect(
      gradientColors(layer.photo, { stepId: layer.id, of: 'fill' })?.map(
        ({ place }) => place,
      ),
    ).toEqual(['from', 'to']);
    expect(gradientColors(photo, { stepId: id, of: 4 })).toBeNull();
  });

  test('are put back as one, in the fill and in an appearance', () => {
    const { photo, id } = graded();
    for (const of of ['fill', 0] as const) {
      const where = { stepId: id, of };
      const before = gradientColors(photo, where) ?? [];
      const { colors, index } = withGradientColor(before, 45, '#abcdef');
      expect(colors[index]).toMatchObject({ at: 45, color: '#abcdef' });
      const next = after(photo, setGradientColors(photo, where, colors));
      expect(plain(next, where)).toHaveLength(before.length + 1);
      expect(plain(next, where)?.[index]).toBe('45 #abcdef');
    }
    expect(setGradientColors(photo, { stepId: id, of: 'fill' }, [])).toBeNull();
  });

  test('turned round keep the swatches they follow', () => {
    const { photo: start, id } = graded();
    const made = addSwatch(start, {
      name: 'Brand',
      color: '#0000ff',
      global: true,
    });
    if (!made) throw new Error('no swatch');
    let photo = after(start, made);
    const where = { stepId: id, of: 'fill' } as const;
    photo = after(photo, applySwatch(photo, [id], made.result, 'fill'));
    photo = after(photo, applySwatch(photo, [id], made.result, 'fillStops.1'));
    const turned = after(
      photo,
      setGradientColors(
        photo,
        where,
        turnedGradient(gradientColors(photo, where) ?? []),
      ),
    );
    expect(
      gradientColors(turned, where)?.map(({ at, swatch }) => [at, !!swatch]),
    ).toEqual([
      [0, false],
      [70, true],
      [40, false],
      [100, true],
    ]);
  });

  test('without an end the nearest is the end, and two stay', () => {
    const { photo, id } = graded();
    const colors = gradientColors(photo, { stepId: id, of: 'fill' }) ?? [];
    const names = (list: readonly { color: string }[]) =>
      list.map(({ color }) => color);
    expect(names(withoutGradientColor(colors, 0))).toEqual([
      '#330000',
      '#660000',
      '#990000',
    ]);
    expect(names(withoutGradientColor(colors, 3))).toEqual([
      '#110000',
      '#330000',
      '#660000',
    ]);
    expect(names(withoutGradientColor(colors, 1))).toEqual([
      '#110000',
      '#330000',
      '#990000',
    ]);
    expect(withoutGradientColor(colors.slice(0, 2), 0)).toHaveLength(2);
  });
});
