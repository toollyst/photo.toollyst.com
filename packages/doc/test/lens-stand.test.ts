import { applyHomography, lensPlaces, NO_LENS, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  canStand,
  canvasMap,
  guidesOf,
  insertStep,
  LENS_TOOL,
  levelBy,
  levelDocument,
  type Perspective,
  type PhotoDocument,
  seenPoint,
  seenSliders,
  setPerspective,
  setToolProp,
  settle,
  standByGuides,
  standByWalls,
  TURN_TOOL,
  takenPoint,
  takenSliders,
  turnOf,
  wallsDocument,
} from '../src';
import { EMPTY, tools } from './fixtures';

const SIZE = { width: 1200, height: 800 };
const PROFILE = {
  name: 'Barrel',
  distortion: [0, -0.05, 0, 0.01],
  red: [1, 0, 0],
  blue: [1, 0, 0],
  vignetting: [0, 0, 0],
};

const set = (
  photo: PhotoDocument,
  toolId: string,
  values: Record<string, unknown>,
): PhotoDocument => {
  let now = photo;
  for (const [key, value] of Object.entries(values)) {
    const edit = setToolProp(now, {
      toolId,
      path: `layer.${key}`,
      value,
      others: [],
    });
    if (edit) now = settle(now, edit);
  }
  return now;
};

type XY = { x: number; y: number };

/** Where a place of the photo as opened is on the photo as seen, in pixels: through the lens, then the canvas. */
function onScreen(photo: PhotoDocument, at: XY): XY {
  const lens = photo.steps.find(({ toolId }) => toolId === LENS_TOOL);
  const tool = getTool(LENS_TOOL);
  const settings =
    lens && tool ? { ...NO_LENS, ...valuesOf(tool, lens) } : NO_LENS;
  const { x, y } = lensPlaces(SIZE, settings as typeof NO_LENS).to(at);
  const rest = photo.steps.filter((step) => step !== lens);
  const made = canvasMap(photo, rest, SIZE);
  if (!made) throw new Error('not known');
  const [u, v] = applyHomography(made.map, x * SIZE.width, y * SIZE.height);
  return { x: u, y: v };
}

const sizeOf = (photo: PhotoDocument) => {
  const made = canvasMap(
    photo,
    photo.steps.filter(({ toolId }) => toolId !== LENS_TOOL),
    SIZE,
  );
  if (!made) throw new Error('not known');
  return made.size;
};

/** Two walls of the photo as opened, as a camera held up and a little askew sees them. */
const LEANING = { ...NO_LENS, vertical: -22, rotate: 2.5 };
const wallsOf = (settings: typeof NO_LENS, across = false) =>
  [0.2, 0.8].map((at) => {
    const { from } = lensPlaces(SIZE, settings);
    return across
      ? { a: from({ x: 0.15, y: at }), b: from({ x: 0.85, y: at }) }
      : { a: from({ x: at, y: 0.15 }), b: from({ x: at, y: 0.85 }) };
  });

/** How far off upright a wall is as the photo is seen, in degrees. */
const lean = (photo: PhotoDocument, wall: { a: XY; b: XY }) => {
  const [a, b] = [onScreen(photo, wall.a), onScreen(photo, wall.b)];
  const off = Math.atan2(b.x - a.x, b.y - a.y) * (180 / Math.PI);
  return Math.abs(((off + 270) % 180) - 90);
};

const CASES: [
  name: string,
  photo: PhotoDocument,
  settings: typeof NO_LENS,
  across: boolean,
][] = [
  ['as opened', EMPTY, LEANING, false],
  [
    'cropped and straightened by hand',
    set(set(EMPTY, TURN_TOOL, { angle: -4 }), CROP_TOOL, {
      area: { x: 0.1, y: 0.05, width: 0.7, height: 0.8 },
    }),
    LEANING,
    false,
  ],
  [
    'on its side, mirrored and straightened',
    set(EMPTY, TURN_TOOL, { rotate: 90, flipH: true, angle: 3 }),
    { ...NO_LENS, horizontal: 18, rotate: -2 },
    true,
  ],
  [
    'with its lens profile on',
    set(EMPTY, LENS_TOOL, { profile: PROFILE }),
    { ...LEANING, profile: PROFILE as typeof NO_LENS.profile },
    false,
  ],
];

describe('walls stood up as the photo is seen', () => {
  it.each(CASES)(
    'by lines drawn on it, %s',
    (_name, photo, settings, across) => {
      const walls = wallsOf(settings, across);
      const seen = sizeOf(photo);
      const drawn = walls.map(({ a, b }) => {
        const [from, to] = [onScreen(photo, a), onScreen(photo, b)];
        return {
          a: { x: from.x / seen.width, y: from.y / seen.height },
          b: { x: to.x / seen.width, y: to.y / seen.height },
        };
      });
      const made = standByGuides(photo, drawn, SIZE) as Perspective;
      const stood = set(photo, LENS_TOOL, { ...made, constrain: true });
      for (const wall of walls) expect(lean(stood, wall)).toBeLessThan(0.3);
      // The straightening set by hand is as it was.
      expect(turnOf(stood)).toEqual(turnOf(photo));
      // The lines are on the walls still, where those are now.
      const now = sizeOf(stood);
      for (const [k, { a }] of guidesOf(stood, SIZE).entries()) {
        const at = onScreen(stood, walls[k].a);
        expect(a.x).toBeCloseTo(at.x / now.width, 3);
        expect(a.y).toBeCloseTo(at.y / now.height, 3);
      }
      // With the last line gone, so is what they did.
      expect(standByGuides(stood, [], SIZE)).toMatchObject({
        rotate: 0,
        vertical: 0,
        horizontal: 0,
        guides: [],
      });
    },
  );

  it.each(CASES)(
    'by those found in it, %s',
    (_name, photo, settings, across) => {
      // Found in the photo with its lens's bend undone, turned as it is seen.
      const plain = { ...settings, profile: null };
      const turn = turnOf(photo);
      const found = wallsOf(plain, across).map(({ a, b }) => {
        const [from, to] = [seenPoint(turn, a), seenPoint(turn, b)];
        return [from.x, from.y, to.x, to.y] as const;
      });
      const made = standByWalls(photo, found, SIZE);
      expect(made?.upright).toBe('off');
      const stood = set(photo, LENS_TOOL, { ...made });
      for (const wall of wallsOf(settings, across)) {
        expect(lean(stood, wall)).toBeLessThan(0.3);
      }
    },
  );

  it('looks for them in the photo without what is set by hand, so it finds the same again', () => {
    const photo = set(
      set(
        set(EMPTY, LENS_TOOL, { profile: PROFILE, vertical: 30, rotate: 3 }),
        TURN_TOOL,
        { rotate: 90, angle: 5 },
      ),
      CROP_TOOL,
      { area: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
    );
    const { steps } = wallsDocument(photo);
    expect(steps.map(({ toolId }) => toolId)).toEqual([LENS_TOOL, TURN_TOOL]);
    expect(steps[0].values).toMatchObject({ vertical: 0, rotate: 0 });
    expect(steps[0].values.profile).toEqual(PROFILE);
    expect(steps[1].values).toMatchObject({ rotate: 90, angle: 0 });
  });

  it('is put on the photo as one edit, its empty edges hidden the first time', () => {
    const made: Perspective = {
      rotate: 1,
      vertical: -20,
      horizontal: 0,
      upright: 'off',
      guides: [],
    };
    const first = setPerspective(EMPTY, made);
    const photo = settle(EMPTY, first as NonNullable<typeof first>);
    expect(tools(photo)).toEqual([LENS_TOOL]);
    expect(photo.steps[0].photoSide).toBe(true);
    expect(photo.steps[0].values).toMatchObject({ ...made, constrain: true });
    expect(photo.selection).toEqual(EMPTY.selection);
    expect(setPerspective(photo, made)).toBeNull();
    // Shown by hand since, they stay shown.
    const shown = set(photo, LENS_TOOL, { constrain: false });
    const next = setPerspective(shown, { ...made, vertical: -10 });
    const again = settle(shown, next as NonNullable<typeof next>);
    expect(again.steps[0].values).toMatchObject({
      vertical: -10,
      constrain: false,
    });
    // On a lens that had a profile alone, they are hidden as well.
    const profiled = set(EMPTY, LENS_TOOL, { profile: PROFILE });
    const over = setPerspective(profiled, made);
    expect(
      settle(profiled, over as NonNullable<typeof over>).steps[0].values,
    ).toMatchObject({ profile: PROFILE, constrain: true });
    const none = { ...made, rotate: 0, vertical: 0 };
    expect(setPerspective(EMPTY, none)).toBeNull();
    // A line that is upright already stays drawn.
    const guides = [{ points: [0.5, 0.2, 0.5, 0.8], size: 1, erase: false }];
    expect(setPerspective(EMPTY, { ...none, guides })).not.toBeNull();
  });

  it('is level by how it leans without what it is straightened by', () => {
    const photo = set(
      set(set(EMPTY, LENS_TOOL, { vertical: 10 }), TURN_TOOL, {
        rotate: 90,
        angle: 5,
      }),
      CROP_TOOL,
      { area: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
    );
    const { steps } = levelDocument(photo);
    expect(steps.map(({ toolId }) => toolId)).toEqual([LENS_TOOL, TURN_TOOL]);
    expect(steps[0]).toBe(photo.steps[0]);
    expect(steps[1].values).toMatchObject({ rotate: 90, angle: 0 });
    const edit = levelBy(photo, -1.234);
    const level = settle(photo, edit as NonNullable<typeof edit>);
    expect(turnOf(level).angle).toBe(1.23);
    expect(levelBy(level, -1.234)).toBeNull();
  });

  it('says when a step after the lens moves the photo where it can’t be told', () => {
    const trimmed = insertStep(EMPTY, {
      toolId: 'layer:trim',
      index: 0,
      others: [],
    });
    const photo = settle(EMPTY, trimmed as NonNullable<typeof trimmed>);
    expect(tools(photo)).toEqual(['layer:trim']);
    expect(canStand(photo, SIZE)).toBe(false);
    expect(standByGuides(photo, [], SIZE)).toBeNull();
    expect(canStand(EMPTY, SIZE)).toBe(true);
  });
});

describe('the perspective’s sliders on a turned photo', () => {
  const SLIDERS = {
    vertical: 30,
    horizontal: -10,
    aspect: 20,
    offsetX: 5,
    offsetY: 0,
  };

  it('are what is seen, and written back the same', () => {
    for (const rotate of [0, 90, 180, 270]) {
      for (const flipH of [false, true]) {
        const photo = set(EMPTY, TURN_TOOL, { rotate, flipH });
        const seen = seenSliders(photo, SLIDERS);
        expect(takenSliders(photo, seen)).toEqual(SLIDERS);
      }
    }
    const onSide = set(EMPTY, TURN_TOOL, { rotate: 90 });
    expect(
      takenSliders(onSide, { ...SLIDERS, vertical: 40, horizontal: 0 }),
    ).toMatchObject({ vertical: 0, aspect: -20 });
  });

  it('widen the top of what is seen, however it is turned', () => {
    for (const rotate of [0, 90, 180, 270]) {
      for (const flipH of [false, true]) {
        const photo = set(EMPTY, TURN_TOOL, { rotate, flipH });
        const none = {
          vertical: 0,
          horizontal: 0,
          aspect: 0,
          offsetX: 0,
          offsetY: 0,
        };
        const taken = takenSliders(photo, { ...none, vertical: -40 });
        const leaned = set(photo, LENS_TOOL, { ...taken });
        const size = sizeOf(leaned);
        // Two places near the top as seen go apart, two near the bottom together.
        const apart = (y: number) => {
          const [a, b] = [0.3, 0.7].map((x) =>
            onScreen(leaned, takenPoint(turnOf(photo), { x, y })),
          );
          return Math.hypot(b.x - a.x, b.y - a.y) / size.width;
        };
        expect(apart(0.2)).toBeGreaterThan(0.42);
        expect(apart(0.8)).toBeLessThan(0.38);
      }
    }
  });
});
