import { profileStretch } from '../core/lens-profile';
import type { Size } from '../core/types';
import type { Straightening } from './gather';
import {
  fitTurn,
  KEYSTONE,
  type LensPlan,
  type LensSettings,
  lensInverse,
  lensPlan,
  type Measured,
  NO_LENS,
} from './lens';

/*
 * Places and lines through a lens correction: where a press on what it
 * makes is in the picture it is made from, and the turn and keystones that
 * stand walls up where they are seen, whatever is done to the photo after.
 * Places are 0–1 of each picture. Pure.
 */

type XY = { x: number; y: number };

/** Rounds of coming nearer to what a lens bent a place from. */
const ROUNDS = 24;

/** The place (half diagonals) that `bend`, by its distance from the middle, puts at (x, y). */
function unbent(
  x: number,
  y: number,
  bend: (r: number) => number,
): [number, number] {
  const far = Math.hypot(x, y);
  let r = far;
  for (let i = 0; i < ROUNDS; i++) r = far / bend(r);
  const by = far ? r / far : 1;
  return [x * by, y * by];
}

/** Freed of what the lens itself did: its profile's distortion, then the slider's. */
function straightened(
  { profile, bend, barrel }: Pick<LensPlan, 'profile' | 'bend' | 'barrel'>,
  x: number,
  y: number,
): [number, number] {
  const own =
    profile && bend !== 0
      ? unbent(x, y, (r) => profileStretch(profile, r, bend))
      : ([x, y] as const);
  return unbent(own[0], own[1], (r) => 1 - barrel * r * r);
}

/** Turned and freed of its keystone, then as wide and as large as it is set. */
function landed(
  plan: Pick<LensPlan, 'stretch' | 'zoom' | 'offX' | 'offY'>,
  [x, y]: readonly [number, number],
  [turn, kv, kh]: readonly number[],
): [number, number] {
  const d = 1 - kv * y - kh * x;
  const [rx, ry] = [x / d, y / d];
  const u = rx * Math.cos(turn) - ry * Math.sin(turn);
  const v = rx * Math.sin(turn) + ry * Math.cos(turn);
  return [
    u * plan.stretch * plan.zoom + plan.offX,
    (v / plan.stretch) * plan.zoom + plan.offY,
  ];
}

const middleOf = ({ width, height }: Size, radius: number) => ({
  /** From 0–1 of a picture to half diagonals from its middle, and back. */
  unit: ({ x, y }: XY): [number, number] => [
    ((x - 0.5) * width) / radius,
    ((y - 0.5) * height) / radius,
  ],
  place: ([u, v]: readonly [number, number]): XY => ({
    x: (u * radius) / width + 0.5,
    y: (v * radius) / height + 0.5,
  }),
});

/** Where a lens correction of a `size` picture puts its places, and takes them from. */
export function lensPlaces(
  size: Size,
  settings: LensSettings,
  measured: Measured | null = null,
): {
  /** Where a place of the result is in the picture. */
  from: (at: XY) => XY;
  /** Where a place of the picture is in the result. */
  to: (at: XY) => XY;
} {
  const plan = lensPlan(size.width, size.height, settings, measured);
  const { unit, place } = middleOf(size, plan.radius);
  const turn = -Math.atan2(plan.sin, plan.cos);
  return {
    from: (at) => place(lensInverse(plan, ...unit(at))),
    to: (at) =>
      place(
        landed(plan, straightened(plan, ...unit(at)), [turn, plan.kv, plan.kh]),
      ),
  };
}

/** A line of the picture: what should stand straight, or lie level. */
export type StandLine = {
  a: XY;
  b: XY;
  /** How much it counts beside the others; 1 when left out. */
  weight?: number;
};

/** The sliders that stand lines up: Rotate in degrees, the keystones −100–100. */
export type Standing = { rotate: number; vertical: number; horizontal: number };

/**
 * The turn and keystones that make lines of a `size` picture upright, those
 * steeper than 45° as they are seen, and level, the others. `settings` is
 * what else the correction does (its profile, its shape); `seen` puts a
 * place of its result where it is on the photo as seen, in pixels: what is
 * done after it (four corners, a turn) counts, so a photo straightened by
 * hand stays as straight. `keystones`: which it may use. Not held to what
 * the sliders reach. Null with no line.
 */
export function standUp(
  lines: readonly StandLine[],
  size: Size,
  settings: LensSettings,
  seen: (at: XY) => XY,
  keystones: 'vertical' | 'horizontal' | 'both' = 'both',
): Standing | null {
  let plan = lensPlan(size.width, size.height, settings);
  const { unit, place } = middleOf(size, plan.radius);
  const drawn = lines
    .map(({ a, b, weight = 1 }) => ({
      a: straightened(plan, ...unit(a)),
      b: straightened(plan, ...unit(b)),
      weight,
    }))
    .filter(({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4);
  if (!drawn.length) return null;
  const wayOf = (line: (typeof drawn)[number], p: readonly number[]) => {
    const from = seen(place(landed(plan, line.a, p)));
    const to = seen(place(landed(plan, line.b, p)));
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  };
  const upright = drawn.map((line) => {
    const { x, y } = wayOf(line, [0, 0, 0]);
    return Math.abs(y) > Math.abs(x);
  });
  let p = [0, 0, 0];
  // Where it lands says how it is seen through four corners, and the size
  // that hides its empty edges is known once it is turned: a few rounds.
  for (let round = 0; round < 3; round++) {
    p = fitTurn(([turn, kv, kh]) =>
      drawn.map((line, k) => {
        const way = wayOf(line, [
          turn,
          keystones === 'horizontal' ? 0 : kv,
          keystones === 'vertical' ? 0 : kh,
        ]);
        return line.weight * (upright[k] ? way.x : way.y);
      }),
    );
    plan = lensPlan(size.width, size.height, {
      ...settings,
      ...slidersOf(p),
    });
  }
  return slidersOf(p);
}

const slidersOf = ([turn, kv, kh]: readonly number[]): Standing => ({
  rotate: (turn * 180) / Math.PI,
  vertical: (kv / KEYSTONE) * 100,
  horizontal: (kh / KEYSTONE) * 100,
});

/** Places across and down the picture that say where a perspective leads. */
const NET = [0.2, 0.5, 0.8];
/** How far each way from them, in half diagonals. */
const BY = 0.1;

/**
 * The sliders that make the photo as it is seen as upright, and as level, as
 * `straight` makes the picture it was found in (`gather`): one of `size`
 * places, that `taken` finds in what the correction is put on. `settings`
 * and `seen` as in `standUp`. With one of the `keystones` only what is
 * upright is gone by. Not held to what the sliders reach.
 */
export function standLike(
  straight: Straightening,
  picture: { size: Size; taken: (at: XY) => XY },
  size: Size,
  settings: LensSettings,
  seen: (at: XY) => XY,
  keystones: 'vertical' | 'horizontal' | 'both',
): Standing {
  const { turn, kv, kh } = straight;
  const half = Math.hypot(size.width, size.height) / 2;
  const own = middleOf(size, half);
  const its = middleOf(picture.size, half);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // Steps up and across from a net of places, as they would be seen: the
  // places of the picture they come from.
  const steps = NET.flatMap((y) => NET.map((x) => its.unit({ x, y }))).flatMap(
    ([x, y]) => {
      const by = 1 - kv * y - kh * x;
      const [u, v] = [(x * cos - y * sin) / by, (x * sin + y * cos) / by];
      const back = (du: number, dv: number) => {
        const [p, q] = [
          (u + du) * cos + (v + dv) * sin,
          (v + dv) * cos - (u + du) * sin,
        ];
        const more = 1 + kv * q + kh * p;
        return own.unit(picture.taken(its.place([p / more, q / more])));
      };
      const upright = { a: back(0, -BY), b: back(0, BY), upright: true };
      return keystones === 'both'
        ? [upright, { a: back(-BY, 0), b: back(BY, 0), upright: false }]
        : [upright];
    },
  );
  let p = [0, 0, 0];
  // As in `standUp`: the size that hides its edges is known once it is turned.
  for (let round = 0; round < 3; round++) {
    const plan = lensPlan(size.width, size.height, {
      ...settings,
      ...slidersOf(p),
    });
    p = fitTurn((q) =>
      steps.map(({ a, b, upright }) => {
        const way = [
          q[0],
          keystones === 'horizontal' ? 0 : q[1],
          keystones === 'vertical' ? 0 : q[2],
        ];
        const from = seen(own.place(landed(plan, a, way)));
        const to = seen(own.place(landed(plan, b, way)));
        const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
        // In tenths: `fitTurn` holds to no change, and an answer is there.
        return (10 * (upright ? to.x - from.x : to.y - from.y)) / length;
      }),
    );
  }
  return slidersOf(p);
}

/** The share of a picture that is left of it straightened so, its empty edges hidden. */
export function keptOf(size: Size, { turn, kv, kh }: Straightening): number {
  const { from } = lensPlaces(size, {
    ...NO_LENS,
    ...slidersOf([turn, kv, kh]),
    constrain: true,
  });
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x, y]) => from({ x, y }));
  const twice = corners.reduce((sum, { x, y }, i) => {
    const next = corners[(i + 1) % 4];
    return sum + x * next.y - next.x * y;
  }, 0);
  return Math.abs(twice) / 2;
}

/** The most a line anywhere in a picture leans otherwise through one correction than through another, in degrees. */
export function turnedApart(
  size: Size,
  one: LensSettings,
  other: LensSettings,
): number {
  const { width, height } = size;
  const ways = [one, other].map((settings) => {
    const { to } = lensPlaces(size, settings);
    const at = (x: number, y: number) => {
      const place = to({ x: x / width, y: y / height });
      return [place.x * width, place.y * height];
    };
    return [1, width / 2, width - 1].flatMap((x) =>
      [1, height / 2, height - 1].flatMap((y) =>
        [
          [1, 0],
          [0, 1],
        ].map(([dx, dy]) => {
          const [a, b] = [at(x - dx, y - dy), at(x + dx, y + dy)];
          return Math.atan2(b[1] - a[1], b[0] - a[0]);
        }),
      ),
    );
  });
  const apart = ways[0].map((way, k) => {
    const by = Math.abs(way - ways[1][k]) % (2 * Math.PI);
    return Math.min(by, 2 * Math.PI - by);
  });
  return (Math.max(...apart) * 180) / Math.PI;
}

/** A line this far off the others once they stand is no wall, in degrees; and this much farther off than half of them. */
const STRAY = 0.6;
const STRAYER = 2.5;
/** Walls at least this far apart, as a share of the width, say how they lean toward each other. */
const APART = 0.2;
/** How far a wall leans is told no nearer than this, in degrees: lines drawn by hand along one differ as much. */
const TOLD = 0.15;
/** What leans this far is no wall that stands, however much farther it leans, in degrees. */
const LEANING = 5;

/** How a line lies as it is seen: degrees off upright, where across, and how long. */
function lying(line: StandLine, place: (at: XY) => XY) {
  const [from, end] = [place(line.a), place(line.b)];
  const [across, down] = [end.x - from.x, end.y - from.y];
  return {
    off: (Math.atan2(Math.abs(across), Math.abs(down)) * 180) / Math.PI,
    at: (from.x + end.x) / 2,
    long: Math.hypot(across, down),
  };
}

/** How far lines lean together as they are seen, in degrees, by their length; NaN for none. */
function leaning(lines: readonly StandLine[], place: (at: XY) => XY): number {
  let [sum, long] = [0, 0];
  for (const line of lines) {
    const { weight = 1 } = line;
    sum += weight * Math.min(LEANING, lying(line, place).off);
    long += weight;
  }
  return sum / long;
}

/**
 * The turn and keystone that stand a photo's walls up, from its long
 * upright lines (`uprightLines`: 0–1 of a picture of what the correction is
 * put on); the horizontal one for a photo that lies on its side after it.
 * Those that lean a way of their own (a rail, a pole) are left out. Null
 * when there are not two walls apart, when the lines in the left or in the
 * right third of the photo would lean more than they did (houses that lean
 * each its own way), and when the sliders don't reach.
 */
export function standWalls(
  lines: readonly (readonly [number, number, number, number])[],
  size: Size,
  settings: LensSettings,
  seen: (at: XY) => XY,
  keystone: 'vertical' | 'horizontal' = 'vertical',
): Standing | null {
  /** Where a perspective puts places, as they are seen, and how wide the photo is there. */
  const through = (perspective: Standing) => {
    const { to } = lensPlaces(size, { ...settings, ...perspective });
    const place = (at: XY) => seen(to(at));
    const across = (x1: number, x2: number) =>
      Math.abs(place({ x: x1, y: 0 }).x - place({ x: x2, y: 1 }).x);
    // By both diagonals: one of them narrows as the photo is turned.
    return { place, wide: (across(0, 1) + across(1, 0)) / 2 };
  };
  const plain = through({ rotate: 0, vertical: 0, horizontal: 0 });
  const middle = plain.place({ x: 0.5, y: 0.5 }).x;
  /** How far across from the middle a line is, −0.5 to 0.5. */
  const aside = (line: StandLine) =>
    (lying(line, plain.place).at - middle) / plain.wide;
  const all = lines.map(([x1, y1, x2, y2]): StandLine => {
    const line = { a: { x: x1, y: y1 }, b: { x: x2, y: y2 } };
    return { ...line, weight: lying(line, seen).long };
  });
  const sides = [-1, 1].map((side) =>
    all.filter((line) => side * aside(line) > 1 / 6),
  );
  let walls = all;
  for (;;) {
    const made = standUp(walls, size, settings, seen, keystone);
    if (!made) return null;
    const { place, wide } = through(made);
    const stood = walls.map((line) => lying(line, place));
    const usual = stood.map(({ off }) => off).sort((a, b) => a - b)[
      stood.length >> 1
    ];
    const most = Math.max(STRAY, STRAYER * usual);
    const kept = walls.filter((_, k) => stood[k].off <= most);
    if (kept.length < walls.length) {
      walls = kept;
      continue;
    }
    const places = stood.map(({ at }) => at);
    const across = Math.max(...places) - Math.min(...places);
    if (walls.length < 2 || across < APART * wide) return null;
    const worse = sides.some(
      (side) => leaning(side, place) > leaning(side, plain.place) + TOLD,
    );
    if (worse) return null;
    return Math.abs(made[keystone]) <= 100 && Math.abs(made.rotate) <= 45
      ? made
      : null;
  }
}
