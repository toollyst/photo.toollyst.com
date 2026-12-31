import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  documentAssets,
  fillWithPattern,
  groupSteps,
  jobsOf,
  makePattern,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A star on a layer of its own, then a square to fill. */
function poster() {
  const star = layered(EMPTY, 'layer:shape', {
    values: { shape: 'star', fill: '#ff0000' },
    name: 'Star',
  });
  const square = layered(star.photo, 'layer:shape', {
    values: { shape: 'rect' },
    name: 'Square',
  });
  return { photo: square.photo, star: star.id, square: square.id };
}

describe('makePattern', () => {
  it('copies the artwork onto a hidden layer of its own, the swatch', () => {
    const { photo, star } = poster();
    const edit = makePattern(photo, [star]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    expect(made.groups[swatch]).toMatchObject({
      name: 'Pattern 1',
      enabled: false,
      board: true,
    });
    const copied = groupSteps(made, swatch).filter(
      (step) => step.toolId !== BOARD_TOOL,
    );
    expect(copied).toHaveLength(1);
    expect(copied[0].id).not.toBe(star);
    expect(copied[0].values.shape).toBe('star');
    // The artwork stays where it was, shown.
    expect(made.steps.find((step) => step.id === star)?.enabled).not.toBe(
      false,
    );
    // The next is Pattern 2; a name of one's own is kept.
    expect(makePattern(made, [star])).toBeTruthy();
    const named = after(made, makePattern(made, [star], { name: 'Stars' }));
    expect(Object.values(named.groups).map((group) => group.name)).toContain(
      'Stars',
    );
  });

  it('puts several pieces of artwork together on one swatch', () => {
    const { photo, star, square } = poster();
    const edit = makePattern(photo, [star, square]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    const inside = groupSteps(made, swatch).filter(
      (step) => step.toolId === 'layer:shape',
    );
    expect(inside.map((step) => step.values.shape).sort()).toEqual([
      'rect',
      'star',
    ]);
  });

  it('makes nothing of nothing', () => {
    expect(makePattern(EMPTY, ['nope'])).toBeNull();
  });
});

describe('fillWithPattern', () => {
  it('fills shapes with the swatch’s artwork, tiled as asked', () => {
    const { photo, star, square } = poster();
    const edit = makePattern(photo, [star]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    const filled = fillWithPattern(made, [square], swatch, {
      tile: 'brick-row',
      offset: '1/3',
      gapX: 20,
      size: 10,
    });
    expect(filled?.result).toEqual([square]);
    const done = after(made, filled);
    expect(done.steps.find((step) => step.id === square)?.values).toMatchObject(
      {
        fillStyle: 'pattern',
        fillPattern: 'art',
        fillPatternArt: swatch,
        fillPatternTile: 'brick-row',
        fillPatternOffset: '1/3',
        fillPatternGapX: 20,
        fillPatternSize: 10,
      },
    );
    // The square's job carries the swatch drawn alone, hidden as it is.
    const job = jobsOf(done).find((each) => each.id === square);
    expect(Object.keys(job?.clips ?? {})).toEqual([swatch]);
    expect(job?.clips?.[swatch].some((each) => each.layers.length)).toBe(true);
  });

  it('fills with a picture, kept with the photo, no layer needed', () => {
    const { photo, square } = poster();
    const filled = fillWithPattern(
      photo,
      [square],
      { picture: 'tile-1' },
      {
        tile: 'hex-row',
        size: 8,
      },
    );
    const done = after(photo, filled);
    expect(done.steps.find((step) => step.id === square)?.values).toMatchObject(
      {
        fillStyle: 'pattern',
        fillPattern: 'image',
        fillPatternImage: 'tile-1',
        fillPatternTile: 'hex-row',
        fillPatternSize: 8,
      },
    );
    // The picture goes with the photo, and no other layer is read.
    expect(documentAssets(done)).toContain('tile-1');
    const job = jobsOf(done).find((each) => each.id === square);
    expect(job?.clips ?? {}).toEqual({});
    expect(fillWithPattern(photo, [square], { picture: '' })).toBeNull();
  });

  it('leaves the swatch’s own artwork, and a missing swatch, alone', () => {
    const { photo, star } = poster();
    const edit = makePattern(photo, [star]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    expect(fillWithPattern(made, [swatch], swatch)).toBeNull();
    expect(fillWithPattern(made, [star], 'missing')).toBeNull();
  });
});
