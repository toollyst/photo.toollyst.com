import { describe, expect, it } from 'vitest';

import {
  type AreaMask,
  BOARD_TOOL,
  documentAssets,
  fillArea,
  fillWithPattern,
  groupSteps,
  isStepOn,
  jobsOf,
  layerEffects,
  makePattern,
  patternSurround,
  patternsMade,
  showPattern,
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

describe('patternsMade', () => {
  it('are the swatches there are to fill with: made here, or filled with already', () => {
    const { photo, star, square } = poster();
    expect(patternsMade(photo)).toEqual([]);
    const edit = makePattern(photo, [star]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    expect(patternsMade(made)).toEqual([{ id: swatch, name: 'Pattern 1' }]);
    // One of another name is one once something is filled with it.
    const named = makePattern(made, [star], { name: 'Stars' });
    const both = after(made, named);
    const stars = named?.result as string;
    expect(patternsMade(both)).toHaveLength(1);
    const filled = after(both, fillWithPattern(both, [square], stars, {}));
    expect(patternsMade(filled)).toContainEqual({ id: stars, name: 'Stars' });
  });

  it('fill what is selected: over all of the picture, shown only there', () => {
    const { photo, star } = poster();
    const edit = makePattern(photo, [star]);
    const made = after(photo, edit);
    const swatch = edit?.result as string;
    const path = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 0.5, y: 0 },
          { x: 0.5, y: 1 },
        ],
      },
    ];
    const mask: AreaMask = { kind: 'path', path, feather: 0, invert: false };
    const done = after(
      made,
      fillArea(made, {
        art: { layer: swatch, size: 8 },
        opacity: 40,
        blend: 'multiply',
        mask,
      }),
    );
    expect(done.steps.at(-1)).toMatchObject({
      toolId: 'layer:shape',
      values: {
        placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        fillStyle: 'pattern',
        fillPatternArt: swatch,
        fillPatternSize: 8,
        strokeWidth: 0,
        opacity: 40,
        blend: 'multiply',
        mask: 'path',
      },
    });
    expect(fillArea(made, { art: { layer: 'gone' }, mask })).toBeNull();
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

  it('repeats a picture in the stroke of a layer and over it', () => {
    const { photo, square } = poster();
    const stroked = after(
      photo,
      fillWithPattern(
        photo,
        [square],
        { picture: 'tile-1' },
        { on: 'stroke', size: 8, x: 25 },
      ),
    );
    const done = after(
      stroked,
      fillWithPattern(
        stroked,
        [square],
        { picture: 'tile-2' },
        { on: 'overlay', angle: 30 },
      ),
    );
    const effects = layerEffects(done, square)?.list;
    expect(effects?.map(({ effect }) => effect)).toEqual([
      'styleStroke',
      'stylePattern',
    ]);
    expect(effects?.[0].values).toMatchObject({
      styleStrokeFill: 'pattern',
      styleStrokePattern: 'image',
      styleStrokePatternImage: 'tile-1',
      styleStrokePatternSize: 8,
      styleStrokePatternX: 25,
    });
    expect(effects?.[1].values).toMatchObject({
      stylePatternName: 'image',
      stylePatternImage: 'tile-2',
      stylePatternAngle: 30,
    });
    expect(documentAssets(done)).toEqual(
      expect.arrayContaining(['tile-1', 'tile-2']),
    );
    // Again: the same stroke takes the other picture.
    const again = after(
      done,
      fillWithPattern(done, [square], { picture: 'tile-3' }, { on: 'stroke' }),
    );
    expect(layerEffects(again, square)?.list).toHaveLength(2);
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

describe('changing a pattern where it repeats', () => {
  /** The poster with its star made a pattern. */
  function patterned() {
    const { photo, star, square } = poster();
    const edit = makePattern(photo, [star]);
    return { photo: after(photo, edit), swatch: edit?.result ?? '', square };
  }

  it('shows its layer to work on, and hides it again', () => {
    const { photo, swatch, square } = patterned();
    const shown = after(
      photo,
      showPattern(photo, swatch, true, { kind: 'group', groupId: swatch }),
    );
    expect(shown.groups[swatch].enabled).toBe(true);
    expect(shown.selection).toEqual({ kind: 'group', groupId: swatch });
    expect(showPattern(shown, swatch, true)).toBeNull();
    const done = after(
      shown,
      showPattern(shown, swatch, false, { kind: 'step', stepId: square }),
    );
    expect(done.groups[swatch].enabled).toBe(false);
    expect(done.selection).toEqual({ kind: 'step', stepId: square });
    expect(showPattern(photo, square, true)).toBeNull();
  });

  const FRAME = { width: 1000, height: 800 };
  const bounds = { x: 330, y: 210, width: 60, height: 50 };
  /** The corner of what is filled with it all round, in pixels. */
  const cornerOf = (made: ReturnType<typeof patternSurround>) => {
    const around = made.steps.find(
      ({ values }) => values.fillStyle === 'pattern',
    );
    const values = around?.values ?? {};
    const { x, y } = values.placement as { x: number; y: number };
    return { x: x * FRAME.width, y: y * FRAME.height, values };
  };

  it('puts it all round, whole repeats from where it lies, and nothing else', () => {
    const { photo, swatch } = patterned();
    const made = patternSurround(photo, swatch, { bounds, frame: FRAME });
    const { x, y, values } = cornerOf(made);
    expect(values).toMatchObject({
      fillPattern: 'art',
      fillPatternArt: swatch,
      fillPatternSize: 7.5,
    });
    expect([x <= 0, y <= 0]).toEqual([true, true]);
    expect((330 - x) / 60).toBeCloseTo(6, 6);
    expect((210 - y) / 50).toBeCloseTo(5, 6);
    // One layer: it is drawn anew for each move of a hand.
    expect(made.steps.filter((step) => isStepOn(made, step))).toHaveLength(1);
    // Its own layer hidden, what is on it there for the copies.
    expect(made.groups[swatch].enabled).toBe(false);
    expect(groupSteps(made, swatch).every(({ enabled }) => enabled)).toBe(true);
    expect(values.fillPatternBackground).toBe('#ffffff');
    // Another picture to look at: the photo is as it was.
    expect(photo.groups[swatch].enabled).toBe(false);
  });

  it('goes by the room its fill leaves, in whole pixels of what is drawn', () => {
    const { photo, swatch } = patterned();
    const made = patternSurround(photo, swatch, {
      bounds,
      frame: FRAME,
      laid: { fillPatternGapX: 50, fillPatternTile: 'brick-row' },
      scale: 0.36,
    });
    const { x, y, values } = cornerOf(made);
    expect(values).toMatchObject({
      fillPatternGapX: 50,
      fillPatternTile: 'brick-row',
    });
    // 90 px across is 32.4 there: 32, and its half gap goes with it.
    const wide = 32 / 0.36;
    expect((330 - 15 * (32 / 32.4) - x) / wide).toBeCloseTo(4, 6);
    // What is behind it shows white through.
    const clear = patternSurround(photo, swatch, {
      bounds,
      frame: FRAME,
      laid: { fillPatternBackground: '#00ff0080' },
    });
    expect(clear.steps.filter((step) => isStepOn(clear, step))).toHaveLength(2);
    // Two rows a repeat, 100 px: 36 there.
    expect((210 - y) / 100).toBeCloseTo(3, 6);
  });
});
