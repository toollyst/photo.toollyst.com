import type { Around } from '../../warp/on-box';
import {
  CHIN,
  type FaceParts,
  faceParts,
  MOUTH_CORNERS,
  type Point,
} from './points';

/*
 * Reshaping a face: where each place of the picture goes. The face's points
 * are only measured, once: its own axes, how far its outline is each way,
 * and the middle and size of each eye, the nose and the mouth. Each of
 * those then goes by a plain rule of its own, all of it as far as the part
 * goes and fading out before the next one (an eye grows, a nose narrows, a
 * jaw comes in), one rule after the other. A place of the result is
 * followed back through them to the place of the picture it shows. No point
 * is moved and nothing is joined up between points: a place asks the rules,
 * so a preview and the full size bend the same. None of them folds the
 * picture over, however far they are set. Plain arithmetic.
 */

/** Each setting −100–100; 0 leaves that part as it is. */
export type FaceShape = {
  width: number;
  jawline: number;
  chin: number;
  forehead: number;
  head: number;
  /** Both eyes, or with `eyesApart` the one on the picture's left. */
  eyeSize: number;
  eyeHeight: number;
  eyeWidth: number;
  eyeTilt: number;
  eyeDistance: number;
  /** With `eyesApart`, the eye on the picture's right. */
  rightEyeSize: number;
  rightEyeHeight: number;
  rightEyeWidth: number;
  rightEyeTilt: number;
  eyesApart: boolean;
  noseHeight: number;
  noseWidth: number;
  smile: number;
  upperLip: number;
  lowerLip: number;
  mouthWidth: number;
  mouthHeight: number;
};

/** Nothing set. */
export const PLAIN_FACE: FaceShape = {
  width: 0,
  jawline: 0,
  chin: 0,
  forehead: 0,
  head: 0,
  eyeSize: 0,
  eyeHeight: 0,
  eyeWidth: 0,
  eyeTilt: 0,
  eyeDistance: 0,
  rightEyeSize: 0,
  rightEyeHeight: 0,
  rightEyeWidth: 0,
  rightEyeTilt: 0,
  eyesApart: false,
  noseHeight: 0,
  noseWidth: 0,
  smile: 0,
  upperLip: 0,
  lowerLip: 0,
  mouthWidth: 0,
  mouthHeight: 0,
};

/** The most each setting does at ±100, as a share of the part's size; a tilt in degrees. */
const MOST = {
  width: 0.12,
  jawline: 0.18,
  chin: 0.12,
  forehead: 0.1,
  head: 0.15,
  eyeSize: 0.4,
  eyeHeight: 0.35,
  eyeWidth: 0.25,
  eyeTilt: 14,
  eyeDistance: 0.06,
  noseHeight: 0.14,
  noseWidth: 0.3,
  smile: 0.36,
  lip: 0.6,
  mouthWidth: 0.2,
  mouthHeight: 0.4,
};

type Vec = Point;
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
const mid = (a: Vec, b: Vec): Vec => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const middle = (points: readonly Vec[]): Vec => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / length, y: a.y / length };
};
const rise = (from: number, to: number, n: number) => {
  const t = Math.min(1, Math.max(0, (n - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const fall = (from: number, to: number, n: number) => 1 - rise(from, to, n);

/** Its own middle and axes: `u` across it to the right, `v` down it. */
type Axes = { at: Vec; u: Vec; v: Vec };
const inAxes = ({ at, u, v }: Axes, p: Vec): Vec => {
  const d = minus(p, at);
  return { x: dot(d, u), y: dot(d, v) };
};
const fromAxes = ({ at, u, v }: Axes, x: number, y: number): Vec => ({
  x: at.x + u.x * x + v.x * y,
  y: at.y + u.y * x + v.y * y,
});

/** An oval round a part, its rim another distance up than down. */
type Rim = { across: number; up: number; down: number };
const past = ({ across, up, down }: Rim, x: number, y: number) =>
  Math.hypot(x / across, y / (y < 0 ? up : down));

/** All of a rule inside `inner`, none past `outer`, evenly less on the way out between. */
function shareOf(inner: Rim, outer: Rim, x: number, y: number): number {
  const out = past(outer, x, y);
  if (out >= 1) return 0;
  const over = past(inner, x, y);
  return over <= 1 ? 1 : fall(0, 1, (over - 1) / (over / out - 1));
}

/** A part's own size, and how far round it the picture may give. */
type Eye = Axes & {
  /** Half as wide and high as it is open. */
  half: Vec;
  inner: Rim;
  outer: Rim;
};
type Nose = Axes & {
  /** From between the eyes to its foot, and half across its wings. */
  length: number;
  half: number;
  /** Where the lip under it begins, in its lengths. */
  lip: number;
};
type Mouth = Axes & { half: number; inner: Rim; outer: Rim };

export type FaceMeasures = Axes & {
  /** Half as wide and as high as it is. */
  a: number;
  b: number;
  /** How far its outline is each way, `WAYS` round from the right by its down. */
  outline: Float64Array;
  /** The eye on the picture's left, then the other. */
  eyes: readonly [Eye, Eye];
  /** Between their middles. */
  apart: number;
  /** How far down it the lips end, in its half height: a longer chin is under them. */
  lips: number;
  nose: Nose;
  mouth: Mouth;
};

const WAYS = 96;
const TURN = 2 * Math.PI;

/** How far the outline is each way round, evened a little: it is told by three dozen places. */
function outlineOf(axes: Axes, oval: readonly Vec[]): Float64Array {
  const told = oval
    .map((p) => {
      const { x, y } = inAxes(axes, p);
      return { way: Math.atan2(y, x), far: Math.hypot(x, y) };
    })
    .sort((p, q) => p.way - q.way);
  const last = told[told.length - 1];
  const round = [
    { way: last.way - TURN, far: last.far },
    ...told,
    { way: told[0].way + TURN, far: told[0].far },
  ];
  let far = new Float64Array(WAYS);
  for (let i = 0, k = 0; i < WAYS; i++) {
    const way = -Math.PI + (i / WAYS) * TURN;
    while (k < round.length - 2 && round[k + 1].way < way) k++;
    const [from, to] = [round[k], round[k + 1]];
    const t = (way - from.way) / (to.way - from.way || 1);
    far[i] = from.far + (to.far - from.far) * Math.min(1, Math.max(0, t));
  }
  for (let times = 0; times < 2; times++) {
    far = far.map(
      (n, i) => (far[(i + WAYS - 1) % WAYS] + 2 * n + far[(i + 1) % WAYS]) / 4,
    );
  }
  return far;
}

function farAt({ outline }: FaceMeasures, x: number, y: number): number {
  const at = ((Math.atan2(y, x) + Math.PI) / TURN) * WAYS;
  const i = Math.floor(at);
  const t = at - i;
  return outline[i % WAYS] * (1 - t) + outline[(i + 1) % WAYS] * t;
}

/** An eye by its two corners, no wider round than to between the eyes and no higher than the brow. */
function eyeOf(
  eye: readonly Vec[],
  brow: readonly Vec[],
  down: Vec,
  apart: number,
): Eye {
  // Both are told from the corner by the temple round to the one by the nose.
  const [outside, inside] = [eye[0], eye[8]];
  const along = unit(minus(outside, inside));
  const u = along;
  const upright = { x: -u.y, y: u.x };
  const v =
    dot(upright, down) >= 0 ? upright : { x: -upright.x, y: -upright.y };
  const at = middle(eye);
  const axes = { at, u, v };
  const wide =
    Math.hypot(outside.x - inside.x, outside.y - inside.y) / 2 || apart / 4;
  const high = Math.max(
    0.3 * wide,
    ...eye.map((p) => Math.abs(inAxes(axes, p).y)),
  );
  const under = Math.min(...brow.map((p) => -inAxes(axes, p).y));
  const inner = { across: 1.02 * wide, up: 1.15 * high, down: 1.15 * high };
  return {
    ...axes,
    half: { x: wide, y: high },
    inner,
    outer: {
      across: Math.max(1.4 * wide, Math.min(2.1 * wide, 0.49 * apart)),
      up: Math.max(1.5 * inner.up, Math.min(0.97 * under, 2.4 * wide)),
      down: Math.max(1.5 * inner.down, 1.7 * wide),
    },
  };
}

/** Measures a face by its parts, in pixels. */
export function measureFace(parts: FaceParts): FaceMeasures {
  const at = middle(parts.oval);
  const v = unit(minus(parts.oval[CHIN], parts.oval[0]));
  const u = { x: v.y, y: -v.x };
  const axes = { at, u, v };
  const oval = parts.oval.map((p) => inAxes(axes, p));
  const a = Math.max(...oval.map(({ x }) => Math.abs(x))) || 1;
  const b = Math.max(...oval.map(({ y }) => Math.abs(y))) || 1;
  const eyesAt = parts.eyes.map(middle);
  const apart = Math.hypot(
    eyesAt[1].x - eyesAt[0].x,
    eyesAt[1].y - eyesAt[0].y,
  );
  const [first, second] = parts.eyes.map((eye, i) =>
    eyeOf(eye, parts.brows[i], v, apart),
  );
  // Its foot, and its wings.
  const [left, , , foot, , , right] = parts.nostrils;
  const top = mid(eyesAt[0], eyesAt[1]);
  const down = unit(minus(mid(mid(left, right), foot), top));
  const noseAxes = { at: top, u: { x: down.y, y: -down.x }, v: down };
  const length = Math.max(0.1 * b, inAxes(noseAxes, foot).y);
  const lipTop = parts.lips[15];
  const nose: Nose = {
    ...noseAxes,
    length,
    half: Math.max(
      0.05 * a,
      Math.abs(inAxes(noseAxes, right).x - inAxes(noseAxes, left).x) / 2,
    ),
    lip: Math.max(1.12, inAxes(noseAxes, lipTop).y / length),
  };
  const [start, end] = MOUTH_CORNERS.map((i) => parts.lips[i]);
  const along = unit(minus(end, start));
  const mouthAxes: Axes = {
    at: mid(start, end),
    u: along,
    v: { x: -along.y, y: along.x },
  };
  if (dot(mouthAxes.v, v) < 0) {
    mouthAxes.u = { x: -along.x, y: -along.y };
    mouthAxes.v = { x: along.y, y: -along.x };
  }
  const half = Math.hypot(end.x - start.x, end.y - start.y) / 2 || 0.3 * a;
  const lips = parts.lips.map((p) => inAxes(mouthAxes, p).y);
  const inner = {
    across: 1.06 * half,
    up: 1.1 * Math.max(0.12 * half, -Math.min(...lips)),
    down: 1.1 * Math.max(0.12 * half, ...lips),
  };
  const mouth: Mouth = {
    ...mouthAxes,
    half,
    inner,
    outer: {
      across: 1.9 * half,
      up: Math.max(1.4 * inner.up, -0.97 * inAxes(mouthAxes, foot).y),
      down: Math.max(
        1.5 * inner.down,
        0.85 * inAxes(mouthAxes, parts.oval[CHIN]).y,
      ),
    },
  };
  return {
    ...axes,
    a,
    b,
    outline: outlineOf(axes, parts.oval),
    eyes: [first, second],
    apart,
    lips: Math.max(...parts.lips.map((p) => inAxes(axes, p).y)) / b,
    nose,
    mouth,
  };
}

/** Where a place of the picture goes by one part, and how far round it that is felt. */
type Rule = { goes: (p: Vec) => Vec; round: Around };

const about = ({ x, y }: Vec, far: number): Around => ({
  left: x - far,
  top: y - far,
  right: x + far,
  bottom: y + far,
});
const reachOf = ({ across, up, down }: Rim) => Math.max(across, up, down);
const isIn = ({ left, top, right, bottom }: Around, { x, y }: Vec) =>
  x > left && x < right && y > top && y < bottom;
const both = (a: Around, b: Around): Around => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/**
 * As much of a stretch by `by` as doesn't fold the picture where it fades
 * from `inner` to `outer` along a line: what it takes there is told by how
 * fast it fades.
 */
function gentle(by: number, inner: number, outer: number): number {
  let most = 1;
  for (let i = 1; i <= 40; i++) {
    const r = inner + ((outer - inner) * i) / 40;
    const step = (outer - inner) * 1e-3;
    const slope =
      (fall(inner, outer, r + step) - fall(inner, outer, r - step)) /
      (2 * step);
    most = Math.max(most, Math.abs(fall(inner, outer, r) + r * slope));
  }
  const all = 0.72 / most;
  return Math.min(all, Math.max(-all, by));
}

/** As much of a shift by `by` as squeezes what lies between `inner` and `outer`, where it fades, to no less than half. */
const kept = (by: number, inner: number, outer: number) => {
  const all = (0.5 * (outer - inner)) / 1.5;
  return Math.min(all, Math.max(-all, by));
};

function eyeRule(
  { inner, outer, ...eye }: Eye,
  size: number,
  height: number,
  width: number,
): Rule | null {
  if (!size && !height && !width) return null;
  const x = gentle(
    (MOST.eyeSize * size + MOST.eyeWidth * width) / 100,
    inner.across,
    outer.across,
  );
  const y = gentle(
    (MOST.eyeSize * size + MOST.eyeHeight * height) / 100,
    inner.up,
    Math.min(outer.up, outer.down),
  );
  return {
    round: about(eye.at, reachOf(outer)),
    goes: (p) => {
      const d = inAxes(eye, p);
      const w = shareOf(inner, outer, d.x, d.y);
      return w ? fromAxes(eye, d.x * (1 + x * w), d.y * (1 + y * w)) : p;
    },
  };
}

/** An eye turned about its middle, its corner by the temple up. */
function tiltRule({ inner, outer, ...eye }: Eye, by: number): Rule | null {
  if (!by) return null;
  const turn = (-MOST.eyeTilt * by * Math.PI) / 18000;
  return {
    round: about(eye.at, reachOf(outer)),
    goes: (p) => {
      const { x, y } = inAxes(eye, p);
      const w = shareOf(inner, outer, x, y);
      if (!w) return p;
      const [c, s] = [Math.cos(turn * w), Math.sin(turn * w)];
      return fromAxes(eye, x * c - y * s, x * s + y * c);
    },
  };
}

/** Both eyes and their brows farther from each other, or nearer. */
function apartRule(face: FaceMeasures, by: number): Rule | null {
  if (!by) return null;
  const eyes = face.eyes.map((eye) => {
    const wide = eye.half.x;
    const inner = { across: 1.2 * wide, up: 1.5 * wide, down: 0.7 * wide };
    const outer = {
      across: Math.max(1.4 * wide, Math.min(2 * wide, face.apart / 2)),
      up: 3 * wide,
      down: 2 * wide,
    };
    const far = kept(
      (face.apart * MOST.eyeDistance * by) / 100,
      inner.across,
      outer.across,
    );
    return { eye, inner, outer, far };
  });
  return {
    round: eyes
      .map(({ eye, outer }) => about(eye.at, reachOf(outer)))
      .reduce(both),
    goes: (p) => {
      for (const { eye, inner, outer, far } of eyes) {
        const { x, y } = inAxes(eye, p);
        const w = shareOf(inner, outer, x, y);
        // `u` of an eye goes from the nose to the temple.
        if (w)
          return { x: p.x + eye.u.x * far * w, y: p.y + eye.u.y * far * w };
      }
      return p;
    },
  };
}

function noseRule(nose: Nose, height: number, width: number): Rule | null {
  if (!height && !width) return null;
  const { length, half, lip } = nose;
  const wide = gentle((MOST.noseWidth * width) / 100, 1.05, 2.3);
  // What is under it, down to the lip, gives.
  const long =
    length * kept((MOST.noseHeight * height) / 100, 1.02, Math.max(1.06, lip));
  return {
    round: about(nose.at, Math.hypot(lip * length, 2.6 * half)),
    goes: (p) => {
      const { x, y } = inAxes(nose, p);
      const t = y / length;
      if (t <= 0.1 || t >= lip) return p;
      const across = Math.abs(x) / half;
      const under = fall(1.02, lip, t);
      const w = fall(1.05, 2.3, across) * rise(0.2, 0.8, t) * under;
      const l = fall(1.2, 2.6, across) * rise(0.15, 0.95, t) * under;
      return w || l ? fromAxes(nose, x * (1 + wide * w), y + long * l) : p;
    },
  };
}

function mouthRule(
  { inner, outer, ...mouth }: Mouth,
  shape: Pick<
    FaceShape,
    'upperLip' | 'lowerLip' | 'mouthWidth' | 'mouthHeight'
  >,
): Rule | null {
  const { upperLip, lowerLip, mouthWidth, mouthHeight } = shape;
  if (!upperLip && !lowerLip && !mouthWidth && !mouthHeight) return null;
  const wide = gentle(
    (MOST.mouthWidth * mouthWidth) / 100,
    inner.across,
    outer.across,
  );
  const lip = (by: number, from: number, to: number) =>
    gentle((MOST.lip * by + MOST.mouthHeight * mouthHeight) / 100, from, to);
  const up = lip(upperLip, inner.up, outer.up);
  const down = lip(lowerLip, inner.down, outer.down);
  return {
    round: about(mouth.at, reachOf(outer)),
    goes: (p) => {
      const { x, y } = inAxes(mouth, p);
      const w = shareOf(inner, outer, x, y);
      return w
        ? fromAxes(mouth, x * (1 + wide * w), y * (1 + (y < 0 ? up : down) * w))
        : p;
    },
  };
}

/** The corners of a mouth up, into the cheeks past the nose on both sides of it. */
function smileRule({ half, outer, ...mouth }: Mouth, by: number): Rule | null {
  if (!by) return null;
  const lift = (half * MOST.smile * by) / 100;
  const lips = { across: 1.06 * half, up: 0.25 * half, down: 0.25 * half };
  const cheeks = {
    across: 1.95 * half,
    up: 1.6 * half,
    down: Math.max(0.8 * half, outer.down),
  };
  const nose = 0.6 / Math.max(0.6 * half, outer.up);
  return {
    round: about(mouth.at, reachOf(cheeks)),
    goes: (p) => {
      const { x, y } = inAxes(mouth, p);
      const w = shareOf(lips, cheeks, x, y);
      const from = Math.min(0.6, Math.max(0, -y * nose));
      const corner = (Math.min(1.1, Math.abs(x) / half) - from) / (1 - from);
      return w && corner > 0
        ? fromAxes(mouth, x, y - lift * corner * corner * w)
        : p;
    },
  };
}

/** How far past the outline a slimmer face is felt, in distances from the middle. */
const ROUND = 1.75;
/** How far in from it: the eyes and the mouth stay nearly as they are. */
const WITHIN = 0.35;

/**
 * The outline by `push`: how far across and down it goes at a place of it,
 * told in the face's half sizes. The picture goes with it from `from` of
 * the way out, and round it.
 */
function outlineRule(
  face: FaceMeasures,
  from: number,
  push: (x: number, y: number) => Vec,
): Rule {
  const { a, b, u, v } = face;
  return {
    round: about(face.at, ROUND * Math.max(...face.outline)),
    goes: (p) => {
      const { x, y } = inAxes(face, p);
      const r = Math.hypot(x, y);
      if (r < 1e-6) return p;
      const n = r / farAt(face, x, y);
      if (n <= from || n >= ROUND) return p;
      const w = n < 1 ? rise(from, 1, n) : fall(1, ROUND, n);
      const by = push(x / n / a, y / n / b);
      return {
        x: p.x + (u.x * by.x + v.x * by.y) * w,
        y: p.y + (u.y * by.x + v.y * by.y) * w,
      };
    },
  };
}

function outlineRules(
  face: FaceMeasures,
  { width, jawline, chin, forehead }: FaceShape,
): (Rule | null)[] {
  const { a, b, lips } = face;
  const most = (by: number, of: number) => (by * of) / 100;
  // The forehead keeps its width; the sides and the jaw take it.
  const sides = most(MOST.width * a, width);
  const jaw = most(MOST.jawline * a, jawline);
  const low = most(MOST.chin * b, chin);
  const high = most(MOST.forehead * b, forehead);
  return [
    width
      ? outlineRule(face, WITHIN, (x, y) => ({
          x: x * sides * fall(0.3, 1, -y),
          y: 0,
        }))
      : null,
    jawline
      ? outlineRule(face, WITHIN, (x, y) => ({
          x: x * jaw * rise(0, 0.85, y),
          y: 0,
        }))
      : null,
    // A chin goes from under the lips.
    chin
      ? outlineRule(face, Math.min(0.8, Math.max(WITHIN, lips)), (x, y) => ({
          x: 0,
          y: low * Math.exp(-((x / 0.55) ** 2)) * Math.max(0, y) ** 2,
        }))
      : null,
    forehead
      ? outlineRule(face, WITHIN, (x, y) => ({
          x: 0,
          y: -high * Math.exp(-((x / 0.8) ** 2)) * Math.max(0, -y) ** 2,
        }))
      : null,
  ];
}

/** The whole head, hair and all, about where it stands on its neck. */
function headRule(face: FaceMeasures, by: number): Rule | null {
  if (!by) return null;
  const { a, b, v } = face;
  const grow = (MOST.head * by) / 100;
  const neck = {
    x: face.at.x + v.x * 0.75 * b,
    y: face.at.y + v.y * 0.75 * b,
  };
  return {
    round: about(face.at, 2.95 * Math.max(a, b)),
    goes: (p) => {
      const { x, y } = inAxes(face, p);
      const w =
        fall(1, 1.8, Math.hypot(x / (1.35 * a), (y + 0.25 * b) / (1.5 * b))) *
        fall(0.85, 1.75, y / b);
      if (!w) return p;
      return {
        x: p.x + (p.x - neck.x) * grow * w,
        y: p.y + (p.y - neck.y) * grow * w,
      };
    },
  };
}

/** What the settings ask for, one rule after the other. */
function rulesOf(face: FaceMeasures, shape: FaceShape): Rule[] {
  const [left, right] = face.eyes;
  const { eyeSize, eyeHeight, eyeWidth, eyeTilt } = shape;
  const other = shape.eyesApart
    ? [shape.rightEyeSize, shape.rightEyeHeight, shape.rightEyeWidth]
    : [eyeSize, eyeHeight, eyeWidth];
  return [
    eyeRule(left, eyeSize, eyeHeight, eyeWidth),
    tiltRule(left, eyeTilt),
    eyeRule(right, other[0], other[1], other[2]),
    tiltRule(right, shape.eyesApart ? shape.rightEyeTilt : eyeTilt),
    apartRule(face, shape.eyeDistance),
    noseRule(face.nose, shape.noseHeight, shape.noseWidth),
    mouthRule(face.mouth, shape),
    smileRule(face.mouth, shape.smile),
    ...outlineRules(face, shape),
    headRule(face, shape.head),
  ].filter((rule) => rule !== null);
}

/** So near is there, of the face's width. */
const THERE = 2e-5;
const TRIES = 24;

/** The place a rule takes to `q`: nearer with each try, as no rule folds. */
function before(rule: Rule, q: Vec, near: number): Vec {
  // What a rule moves stays within its bounds.
  if (!isIn(rule.round, q)) return q;
  let p = q;
  for (let i = 0; i < TRIES; i++) {
    const at = rule.goes(p);
    const [dx, dy] = [q.x - at.x, q.y - at.y];
    if (Math.abs(dx) < near && Math.abs(dy) < near) break;
    p = { x: p.x + dx, y: p.y + dy };
  }
  return p;
}

export type FaceMap = {
  face: FaceMeasures;
  /** Where a place of the picture goes. */
  goes(p: Vec): Vec;
  /** The place of the picture that shows at one of the result. */
  shows(q: Vec): Vec;
  /** Past this nothing moves. */
  round: Around;
};

/** What the settings do to a face that is measured; null when nothing moves. */
export function mapFace(face: FaceMeasures, shape: FaceShape): FaceMap | null {
  const rules = isPlainShape(shape) ? [] : rulesOf(face, shape);
  if (!rules.length) return null;
  const back = [...rules].reverse();
  const near = THERE * face.a;
  return {
    face,
    goes: (p) => rules.reduce((at, rule) => rule.goes(at), p),
    shows: (q) => back.reduce((at, rule) => before(rule, at, near), q),
    round: rules.map(({ round }) => round).reduce(both),
  };
}

/** What the settings do to a face on a picture `width` × `height`; null when nothing moves, or there is no face. */
export function faceMap(
  points: readonly number[],
  shape: FaceShape,
  width: number,
  height: number,
): FaceMap | null {
  const parts = isPlainShape(shape) ? null : faceParts(points, width, height);
  return parts && mapFace(measureFace(parts), shape);
}

/** True when every setting is 0. */
export const isPlainShape = ({ eyesApart, ...shape }: FaceShape) =>
  Object.entries(shape).every(
    ([key, n]) => !n || (!eyesApart && key.startsWith('rightEye')),
  );
