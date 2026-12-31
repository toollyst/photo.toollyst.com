import { keptOf, lensPlaces, NO_LENS, type Straightening } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  CROP_TOOL,
  insertStep,
  LENS_TOOL,
  lensLevelDocument,
  levelByLens,
  onItsSide,
  PERSPECTIVE_CROP_TOOL,
  type PhotoDocument,
  type StandBy,
  type Stood,
  setPerspective,
  settle,
  standByGathered,
  TURN_TOOL,
  takenPoint,
  turnOf,
  wallsDocument,
} from '../../src';
import { onScreen, PROFILE, SIZE, set } from '../canvas/on-screen';
import { EMPTY, tools } from '../fixtures';

const KEYSTONE = 0.6;
const by = (
  rotate: number,
  vertical: number,
  horizontal = 0,
): Straightening => ({
  turn: (rotate * Math.PI) / 180,
  kv: (vertical / 100) * KEYSTONE,
  kh: (horizontal / 100) * KEYSTONE,
});

/** A correction by a straightening alone. */
const lensOf = ({ turn, kv, kh }: Straightening) => ({
  ...NO_LENS,
  rotate: (turn * 180) / Math.PI,
  vertical: (kv / KEYSTONE) * 100,
  horizontal: (kh / KEYSTONE) * 100,
});

/** Lines of the photo as opened that `straight` makes upright, or level, in the photo as its lens and its quarter turns leave it. */
function linesOf(photo: PhotoDocument, straight: Straightening, level = false) {
  const turn = turnOf(photo);
  const flat = onItsSide(turn)
    ? { width: SIZE.height, height: SIZE.width }
    : SIZE;
  const bent = photo.steps.find(({ toolId }) => toolId === LENS_TOOL)?.values
    .profile as typeof NO_LENS.profile;
  const place = (x: number, y: number) =>
    lensPlaces(SIZE, { ...NO_LENS, profile: bent }).from(
      takenPoint(turn, lensPlaces(flat, lensOf(straight)).from({ x, y })),
    );
  return [0.3, 0.7].map((at) =>
    level
      ? { a: place(0.25, at), b: place(0.75, at) }
      : { a: place(at, 0.25), b: place(at, 0.75) },
  );
}

/** How far off upright, or level, they are as the photo is seen: the most of them, in degrees. */
const offOf = (
  photo: PhotoDocument,
  lines: ReturnType<typeof linesOf>,
  level = false,
) =>
  Math.max(
    ...lines.map(({ a, b }) => {
      const [from, to] = [onScreen(photo, a), onScreen(photo, b)];
      const way = Math.atan2(to.y - from.y, to.x - from.x) * (180 / Math.PI);
      const off = (((way + (level ? 0 : 90)) % 180) + 180) % 180;
      return Math.min(off, 180 - off);
    }),
  );

const stood = (photo: PhotoDocument, made: Stood | null) =>
  set(photo, LENS_TOOL, { ...made?.perspective, constrain: true });

const find = (
  photo: PhotoDocument,
  upright: Straightening,
  full: Straightening | null,
  how: StandBy,
) => standByGathered(photo, { upright, full }, how, SIZE);

const CASES: [name: string, photo: PhotoDocument][] = [
  ['as opened', EMPTY],
  [
    'cropped and straightened by hand',
    set(set(EMPTY, TURN_TOOL, { angle: -4 }), CROP_TOOL, {
      area: { x: 0.1, y: 0.05, width: 0.7, height: 0.8 },
    }),
  ],
  [
    'on its side, mirrored and straightened',
    set(EMPTY, TURN_TOOL, { rotate: 90, flipH: true, angle: 3 }),
  ],
  ['upside down', set(EMPTY, TURN_TOOL, { rotate: 180, flipV: true })],
  ['with its lens profile on', set(EMPTY, LENS_TOOL, { profile: PROFILE })],
  [
    'made wider and moved by its lens',
    set(EMPTY, LENS_TOOL, { aspect: 30, offsetX: 12, scale: 120 }),
  ],
];

describe('what gathers, as sliders', () => {
  it.each(CASES)(
    'stands up and lays level what is seen, %s',
    (_name, photo) => {
      const upright = by(2.5, -22);
      const full = by(-1.5, 18, -14);
      const walls = stood(photo, find(photo, upright, null, 'vertical'));
      expect(offOf(walls, linesOf(photo, upright))).toBeLessThan(0.05);
      const both = stood(photo, find(photo, upright, full, 'full'));
      expect(offOf(both, linesOf(photo, full))).toBeLessThan(0.05);
      expect(offOf(both, linesOf(photo, full, true), true)).toBeLessThan(0.05);
      // What is set by hand after the lens is as it was.
      expect(turnOf(both)).toEqual(turnOf(photo));
    },
  );

  it('stands walls up through four corners cropped to after the lens', () => {
    const photo = set(EMPTY, PERSPECTIVE_CROP_TOOL, {
      corners: [
        {
          points: [0.1, 0.08, 0.92, 0.05, 0.95, 0.93, 0.06, 0.9],
          size: 1,
          erase: false,
        },
      ],
    });
    expect(photo.steps).toHaveLength(1);
    const upright = by(1, 12);
    const made = find(photo, upright, null, 'vertical');
    expect(offOf(stood(photo, made), linesOf(photo, upright))).toBeLessThan(
      0.3,
    );
  });

  it('writes the same again, and only what the button says', () => {
    const [upright, full] = [by(2.5, -22), by(2.5, -22, 14)];
    const first = find(EMPTY, upright, full, 'full');
    expect(first?.perspective).toEqual({
      rotate: 2.5,
      vertical: -22,
      horizontal: 14,
      upright: 'off',
      guides: [],
    });
    expect(first).toMatchObject({ changes: true, said: null });
    const photo = stood(EMPTY, first);
    expect(find(photo, upright, full, 'full')).toEqual({
      ...first,
      changes: false,
      said: 'straight',
    });
    // Walls alone: what lay level by hand or by a button goes.
    const walls = find(photo, upright, full, 'vertical');
    expect(walls?.perspective).toMatchObject({ vertical: -22, horizontal: 0 });
    expect(walls).toMatchObject({ changes: true, said: null });
  });

  it('says a photo that stands does, and rights one leaned by hand', () => {
    const none = by(0, 0);
    expect(find(EMPTY, none, null, 'auto')).toMatchObject({
      changes: false,
      said: 'straight',
    });
    const leaned = set(EMPTY, LENS_TOOL, { vertical: 40 });
    const made = find(leaned, none, null, 'auto');
    expect(made).toMatchObject({ changes: true, said: null });
    expect(made?.perspective).toMatchObject({ vertical: 0, rotate: 0 });
    // Only its levels are off: the uprights are the same with and without.
    const level = set(EMPTY, LENS_TOOL, { horizontal: 6 });
    expect(find(level, none, null, 'vertical')?.changes).toBe(true);
    // Measured as it is drawn, an old Upright is nowhere in the sliders.
    const old = set(EMPTY, LENS_TOOL, { upright: 'full' });
    expect(find(old, none, none, 'full')).toMatchObject({
      changes: true,
      said: null,
      perspective: { upright: 'off' },
    });
  });

  it('says when only walls stand, each time it is asked', () => {
    const upright = by(1, 20);
    const made = find(EMPTY, upright, null, 'full');
    expect(made).toMatchObject({ changes: true, said: 'uprights' });
    const again = find(stood(EMPTY, made), upright, null, 'full');
    expect(again).toMatchObject({ changes: false, said: 'uprights' });
    expect(find(EMPTY, upright, null, 'vertical')?.said).toBeNull();
    // What is level already is no less than asked.
    expect(find(EMPTY, upright, upright, 'full')?.said).toBeNull();
  });

  it('auto leaves enough of the photo: first by what lies level, then by how far walls stand', () => {
    const kept = ({ perspective }: Stood) => {
      const { rotate, vertical, horizontal } = perspective;
      return (
        keptOf(SIZE, by(rotate, vertical, horizontal)) /
        keptOf(SIZE, by(rotate, 0))
      );
    };
    // Little: all of it.
    const few = find(EMPTY, by(2, 20), by(2, 20, 8), 'auto') as Stood;
    expect(few.perspective).toMatchObject({ vertical: 20, horizontal: 8 });
    expect(few.said).toBeNull();
    expect(kept(few)).toBeGreaterThan(0.7);
    // The levels take too much: the walls stand all the way without them.
    const more = find(EMPTY, by(2, 40), by(2, 40, 45), 'auto') as Stood;
    expect(more.perspective).toMatchObject({ vertical: 40, horizontal: 0 });
    expect(more.said).toBe('uprights');
    // The walls do: as far as is left, both of them nearer to upright.
    const steep = by(3, 95);
    const most = find(EMPTY, steep, by(3, 95, 45), 'auto') as Stood;
    expect(most.said).toBe('part');
    expect(kept(most)).toBeGreaterThan(0.699);
    expect(kept(most)).toBeLessThan(0.71);
    expect(most.perspective.rotate).toBeCloseTo(3, 1);
    const walls = linesOf(EMPTY, steep);
    for (const wall of walls) {
      expect(offOf(stood(EMPTY, most), [wall])).toBeLessThan(
        offOf(EMPTY, [wall]),
      );
    }
    // The others stand it up all the way.
    expect(
      find(EMPTY, steep, null, 'vertical')?.perspective.vertical,
    ).toBeCloseTo(95, 1);
  });

  it('goes to the end of the sliders for walls that ask for more, and says so', () => {
    const steep = by(-2, -130);
    for (const how of ['vertical', 'full'] as const) {
      const made = find(EMPTY, steep, null, how);
      expect(made).toMatchObject({ changes: true, said: 'part' });
      expect(made?.perspective).toMatchObject({ vertical: -100 });
      expect(made?.perspective.rotate).toBeCloseTo(-2, 1);
      const again = find(stood(EMPTY, made), steep, null, how);
      expect(again).toMatchObject({ changes: false, said: 'part' });
    }
  });
});

describe('only the turn of a lens correction', () => {
  const level = (photo: PhotoDocument, lean: number) =>
    levelByLens(photo, lean, SIZE) as Stood;

  it.each([
    ['as opened', EMPTY],
    ['straightened by hand', set(EMPTY, TURN_TOOL, { angle: -4 })],
    ['in a mirror', set(EMPTY, TURN_TOOL, { flipH: true, angle: 3 })],
    ['on its side', set(EMPTY, TURN_TOOL, { rotate: 270 })],
    ['with its walls stood up', set(EMPTY, LENS_TOOL, { vertical: 20 })],
  ])('makes level what leans, %s', (_name, photo) => {
    // A horizon that leans 2.5° in the photo as its lens and its quarter
    // turns leave it.
    const seen = lensLevelDocument(photo) as PhotoDocument;
    expect(turnOf(seen).angle).toBe(0);
    const turned = set(photo, LENS_TOOL, { ...level(photo, 2.5).perspective });
    const { rotate, vertical, horizontal, upright } =
      turned.steps.find(({ toolId }) => toolId === LENS_TOOL)?.values ?? {};
    const was = photo.steps.find(({ toolId }) => toolId === LENS_TOOL)?.values;
    expect({ vertical, horizontal, upright }).toEqual({
      vertical: was?.vertical ?? 0,
      horizontal: 0,
      upright: 'off',
    });
    // Through its lens turned by nothing, a level line of the result is
    // where one that leans 2.5° is.
    const bare = set(turned, LENS_TOOL, { rotate: 0 });
    const flat = set(bare, TURN_TOOL, { angle: 0 });
    const place = (at: { x: number; y: number }) =>
      lensPlaces(SIZE, {
        ...NO_LENS,
        vertical: Number(vertical),
      }).from(at);
    const ends = [0.45, 0.55].flatMap((x) =>
      [0.45, 0.55].map((y) => place({ x, y })),
    );
    const lean = (of: PhotoDocument) => {
      const [a, , c] = ends.map((at) => onScreen(of, at));
      return Math.atan2(c.y - a.y, c.x - a.x) * (180 / Math.PI);
    };
    const by = lean(turned) - lean(flat);
    expect(((by + 540) % 360) - 180).toBeCloseTo(-2.5, 1);
    expect(Number(rotate)).not.toBe(0);
    // Asked again, it is as it was.
    expect(level(turned, 2.5)).toMatchObject({
      changes: false,
      said: 'straight',
    });
  });
});

describe('a lens correction that isn’t the photo’s own', () => {
  /** With one over all there is; on layer `layerId`, when it is given. */
  const on = (photo: PhotoDocument, layerId?: string) => {
    const made = insertStep(photo, {
      toolId: LENS_TOOL,
      index: photo.steps.length,
      others: [],
    });
    const after = settle(photo, made as NonNullable<typeof made>);
    const lens = String(made?.result);
    const steps = after.steps.map((step) =>
      step.id === lens && layerId ? { ...step, groupId: layerId } : step,
    );
    return { photo: { ...after, steps }, lens };
  };
  const board = (photo: PhotoDocument) => {
    const made = addBoard(photo, { name: 'Layer', values: {}, others: [] });
    const after = settle(photo, made as NonNullable<typeof made>);
    const step = after.steps.find(({ id }) => id === made?.result);
    return { photo: after, id: step?.groupId ?? String(made?.result) };
  };

  it('is set by what it is put on, the photo’s own left alone', () => {
    const base = board(
      set(set(EMPTY, LENS_TOOL, { vertical: 8 }), TURN_TOOL, { rotate: 90 }),
    );
    const { photo, lens } = on(base.photo);
    const under = wallsDocument(photo, lens);
    expect(tools(under as PhotoDocument)).toEqual(
      tools(photo).slice(0, tools(photo).lastIndexOf(LENS_TOOL) + 1),
    );
    expect(under.steps.at(-1)?.values).toMatchObject({ vertical: 0 });
    expect(under.steps[0].values).toMatchObject({ vertical: 8 });
    const made = standByGathered(
      photo,
      { upright: by(1, 15), full: by(1, 15, 6) },
      'full',
      SIZE,
      lens,
    ) as Stood;
    expect(made.perspective).toMatchObject({
      rotate: 1,
      vertical: 15,
      horizontal: 6,
    });
    const edit = setPerspective(photo, made.perspective, [], lens);
    const after = settle(photo, edit as NonNullable<typeof edit>);
    const own = after.steps.filter(({ toolId }) => toolId === LENS_TOOL);
    expect(own[0].values).toMatchObject({ vertical: 8 });
    expect(own.at(-1)?.values).toMatchObject({ vertical: 15, constrain: true });
  });

  it('on a layer is set by what is on that layer', () => {
    const below = board(EMPTY);
    const { photo: text } = on(below.photo, below.id);
    const above = board(text);
    const { photo, lens } = on(above.photo, above.id);
    const under = wallsDocument(photo, lens);
    expect(new Set(under.steps.map(({ groupId }) => groupId))).toEqual(
      new Set([above.id]),
    );
    expect(under.steps.at(-1)?.id).toBe(lens);
  });
});
