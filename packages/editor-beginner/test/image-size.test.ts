import { imageSizePlan, type PhotoDocument, printCheck } from '@photo/doc';
import { getTool } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import {
  isBlankBottom,
  NO_PAPER,
  type Paper,
  printOf,
  shownSize,
  sizingOf,
  TYPED_PAPER,
} from '../src/features/image-size/lib/sizing';

const PHOTO = { width: 1000, height: 800 };
const any = () => true;

const photoWith = (
  ...steps: [kind: string, values?: Record<string, unknown>, on?: boolean][]
): Pick<PhotoDocument, 'steps' | 'groups'> => ({
  groups: {},
  steps: steps.map(([kind, values = {}, enabled = true], index) => {
    const toolId = `layer:${kind}`;
    if (!getTool(toolId)) throw new Error(`no ${toolId}`);
    return { id: String(index), toolId, values, enabled };
  }),
});

describe('a bottom the model has nothing to bring back to', () => {
  test('is a canvas made here, unless other photos are put on it', () => {
    expect(isBlankBottom(photoWith(), 'canvas')).toBe(true);
    expect(isBlankBottom(photoWith(), 'file')).toBe(false);
    expect(isBlankBottom(photoWith(), undefined)).toBe(false);
    expect(isBlankBottom(photoWith(['collage'], ['upscale']), 'canvas')).toBe(
      false,
    );
    expect(isBlankBottom(photoWith(['panorama']), 'canvas')).toBe(false);
    // Hidden, it puts nothing there.
    expect(isBlankBottom(photoWith(['collage', {}, false]), 'canvas')).toBe(
      true,
    );
  });

  test('opens as standard where an agent used the model', () => {
    const photo = photoWith(['upscale', { factor: '2' }]);
    expect(sizingOf(photo, PHOTO, false)).toMatchObject({ ai: true });
    expect(sizingOf(photo, PHOTO, true)).toMatchObject({
      ai: false,
      size: { by: 'scale', scale: 200 },
    });
  });
});

describe('what the fields show', () => {
  const show = (size: Parameters<typeof shownSize>[0]['size']) => {
    const sizing = { size, ai: false, smoothing: 'automatic', reduceNoise: 0 };
    return shownSize(sizing, imageSizePlan(PHOTO, sizing, any), PHOTO);
  };

  test('is one size, however it was set', () => {
    const twice = { width: 2000, height: 1600, scale: 200 };
    expect(show({ by: 'scale', scale: 200 })).toEqual(twice);
    expect(show({ by: 'width', width: 2000 })).toEqual(twice);
    expect(show({ by: 'height', height: 1600 })).toEqual(twice);
  });

  test('is no percentage once the sides differ, and nothing for an empty field', () => {
    expect(
      show({ by: 'free', width: 2000, height: 800, fill: 'stretch' }),
    ).toEqual({ width: 2000, height: 800, scale: Number.NaN });
    expect(show({ by: 'width', width: Number.NaN })).toEqual({
      width: Number.NaN,
      height: Number.NaN,
      scale: Number.NaN,
    });
  });
});

describe('how it prints', () => {
  const paper = (change: Partial<Paper>): Paper => ({
    name: NO_PAPER,
    width: 200,
    height: 300,
    unit: 'mm',
    ...change,
  });

  test('is the agent’s check, on a paper by name or typed', () => {
    const size = { width: 2480, height: 3508 };
    expect(printOf(size, paper({}))).toBeNull();
    expect(printOf(size, paper({ name: 'a4' }))).toEqual(
      printCheck(size, 'a4'),
    );
    expect(
      printOf(
        size,
        paper({ name: TYPED_PAPER, width: 8.5, height: 11, unit: 'in' }),
      ),
    ).toMatchObject({ dpi: printCheck(size, 'letter')?.dpi });
    expect(
      printOf(size, paper({ name: TYPED_PAPER, width: Number.NaN })),
    ).toBeNull();
  });
});
