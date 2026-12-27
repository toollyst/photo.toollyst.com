import { describe, expect, it } from 'vitest';

import {
  type FaceShape,
  faceMap,
  isPlainShape,
  measureFace,
  PLAIN_FACE,
} from '../../../src/layers/face/map';
import { faceParts, type Point } from '../../../src/layers/face/points';
import { FACE } from './drawn-face';
import { seenFace } from './real-face';

const SIDE = 1000;

const partsOf = (points: readonly number[], side = SIDE) => {
  const parts = faceParts(points, side, side);
  if (!parts) throw new Error('no face');
  return parts;
};
const mapped = (
  shape: Partial<FaceShape>,
  points: readonly number[] = FACE,
  side = SIDE,
) => {
  const map = faceMap(points, { ...PLAIN_FACE, ...shape }, side, side);
  if (!map) throw new Error('nothing moves');
  return map;
};

/** The face tilted. */
const turned = (degrees: number) => {
  const t = (degrees * Math.PI) / 180;
  const points: number[] = [];
  for (let i = 0; i < FACE.length; i += 2) {
    const x = FACE[i] - 0.5;
    const y = FACE[i + 1] - 0.5;
    points.push(
      0.5 + x * Math.cos(t) - y * Math.sin(t),
      0.5 + x * Math.sin(t) + y * Math.cos(t),
    );
  }
  return points;
};

/** How much wider, or higher, a run of points is after. */
const span = (points: readonly Point[], along: 'x' | 'y') =>
  Math.max(...points.map((p) => p[along])) -
  Math.min(...points.map((p) => p[along]));

const PARTS = partsOf(FACE);
const after = (shape: Partial<FaceShape>) => {
  const { goes } = mapped(shape);
  return {
    oval: PARTS.oval.map(goes),
    eyes: PARTS.eyes.map((eye) => eye.map(goes)),
    lips: PARTS.lips.map(goes),
    brows: PARTS.brows.map((brow) => brow.map(goes)),
    nostrils: PARTS.nostrils.map(goes),
  };
};
/** How far each part's points went at the most, in px of the 1000 px picture. */
const moves = (shape: Partial<FaceShape>) => {
  const to = after(shape);
  const most = (from: readonly Point[], there: readonly Point[]) =>
    Math.max(
      ...from.map((p, i) => Math.hypot(there[i].x - p.x, there[i].y - p.y)),
    );
  return {
    outline: most(PARTS.oval, to.oval),
    left: most(PARTS.eyes[0], to.eyes[0]),
    right: most(PARTS.eyes[1], to.eyes[1]),
    lips: most(PARTS.lips, to.lips),
    brows: most(PARTS.brows.flat(), to.brows.flat()),
    nostrils: most(PARTS.nostrils, to.nostrils),
  };
};

describe('measureFace', () => {
  it('tells a face by its own size and parts, however it is turned', () => {
    for (const degrees of [0, 25, -70, 180]) {
      const face = measureFace(partsOf(turned(degrees)));
      expect(face.a).toBeCloseTo(150, 0);
      expect(face.b).toBeCloseTo(200, 0);
      expect(face.apart).toBeCloseTo(120, 0);
      expect(face.eyes[0].half.x).toBeCloseTo(30, 0);
      expect(face.eyes[0].half.y).toBeCloseTo(12, 0);
      expect(face.mouth.half).toBeCloseTo(50, 0);
      const down = (degrees * Math.PI) / 180;
      expect(face.v.x).toBeCloseTo(-Math.sin(down), 2);
      expect(face.v.y).toBeCloseTo(Math.cos(down), 2);
    }
  });
});

describe('faceMap', () => {
  it('is nothing when no setting is set, or there is no face', () => {
    expect(isPlainShape(PLAIN_FACE)).toBe(true);
    expect(faceMap(FACE, PLAIN_FACE, SIDE, SIDE)).toBeNull();
    expect(faceMap([], { ...PLAIN_FACE, width: -30 }, SIDE, SIDE)).toBeNull();
    // The other eye's own values say nothing while both go together.
    const other = { ...PLAIN_FACE, rightEyeSize: 40 };
    expect(isPlainShape(other)).toBe(true);
    expect(isPlainShape({ ...other, eyesApart: true })).toBe(false);
  });

  it('makes the eyes bigger, higher, wider', () => {
    const bigger = after({ eyeSize: 50 }).eyes[0];
    expect(span(bigger, 'x')).toBeCloseTo(60 * 1.2, 0);
    expect(span(bigger, 'y')).toBeCloseTo(24 * 1.2, 0);
    const higher = after({ eyeHeight: 50 }).eyes[0];
    expect(span(higher, 'x')).toBeCloseTo(60, 0);
    expect(span(higher, 'y')).toBeCloseTo(24 * 1.175, 0);
    const wider = after({ eyeWidth: 50 }).eyes[1];
    expect(span(wider, 'x')).toBeCloseTo(60 * 1.125, 0);
    expect(span(wider, 'y')).toBeCloseTo(24, 0);
  });

  it('tilts both eyes up at the temples, the same way either side', () => {
    const { eyes } = after({ eyeTilt: 50 });
    // The corner by the temple goes up and the one by the nose down.
    for (const eye of eyes) {
      expect(eye[0].y).toBeLessThan(440 - 3);
      expect(eye[8].y).toBeGreaterThan(440 + 3);
    }
    expect(eyes[0][0].y).toBeCloseTo(eyes[1][0].y, 3);
  });

  it('changes one eye alone when they are set apart', () => {
    const one = moves({ eyesApart: true, eyeSize: 50 });
    expect(one.left).toBeGreaterThan(4);
    expect(one.right).toBeLessThan(0.01);
    const other = moves({ eyesApart: true, rightEyeSize: 50 });
    expect(other.left).toBeLessThan(0.01);
    expect(other.right).toBeGreaterThan(4);
  });

  it('sets the eyes farther apart, with their brows', () => {
    const { eyes, brows } = after({ eyeDistance: 100 });
    const middle = (points: readonly Point[]) =>
      points.reduce((sum, p) => sum + p.x, 0) / points.length;
    expect(middle(eyes[1]) - middle(eyes[0])).toBeCloseTo(120 * 1.12, 0);
    expect(middle(brows[1]) - middle(brows[0])).toBeGreaterThan(120 * 1.09);
  });

  it('narrows a nose at its wings and makes it longer, over the lip', () => {
    const narrow = after({ noseWidth: -100 }).nostrils;
    expect(span(narrow, 'x')).toBeLessThan(36 * 0.75);
    const long = moves({ noseHeight: 100 });
    expect(long.nostrils).toBeGreaterThan(5);
    expect(long.lips).toBeLessThan(0.5);
    const { nostrils } = after({ noseHeight: 100 });
    expect(nostrils[3].y).toBeGreaterThan(PARTS.nostrils[3].y + 3);
  });

  it('lifts the corners of a mouth, and fills each lip by itself', () => {
    const { lips } = after({ smile: 50 });
    expect(lips[0].y).toBeLessThan(600 - 7);
    expect(lips[10].y).toBeCloseTo(lips[0].y, 3);
    expect(Math.abs(lips[15].y - PARTS.lips[15].y)).toBeLessThan(0.5);
    const upper = after({ upperLip: 100 }).lips;
    expect(upper[15].y).toBeLessThan(PARTS.lips[15].y - 4);
    expect(Math.abs(upper[5].y - PARTS.lips[5].y)).toBeLessThan(0.01);
    const lower = after({ lowerLip: 100 }).lips;
    expect(lower[5].y).toBeGreaterThan(PARTS.lips[5].y + 4);
    expect(Math.abs(lower[15].y - PARTS.lips[15].y)).toBeLessThan(0.01);
    expect(span(after({ mouthWidth: 50 }).lips, 'x')).toBeCloseTo(110, 0);
    expect(span(after({ mouthHeight: 50 }).lips, 'y')).toBeCloseTo(36, 0);
  });

  it('makes a face slimmer, its jaw narrower, its chin and forehead longer', () => {
    const slim = after({ width: -50 }).oval;
    expect(span(slim, 'x')).toBeCloseTo(300 * 0.94, 0);
    expect(slim[0].y).toBeCloseTo(PARTS.oval[0].y, 1);
    const jaw = after({ jawline: -100 }).oval;
    // Level with the mouth, not with the eyes.
    const at = (i: number) => PARTS.oval[i].x - jaw[i].x;
    expect(at(13)).toBeGreaterThan(12);
    expect(Math.abs(at(8))).toBeLessThan(1);
    const chin = after({ chin: 100 }).oval;
    expect(chin[18].y - 700).toBeCloseTo(24, 0);
    expect(Math.abs(chin[0].y - 300)).toBeLessThan(0.01);
    const forehead = after({ forehead: 100 }).oval;
    expect(300 - forehead[0].y).toBeCloseTo(20, 0);
    expect(Math.abs(forehead[18].y - 700)).toBeLessThan(0.01);
  });

  it('makes the whole head smaller about its neck', () => {
    const small = after({ head: -100 });
    expect(span(small.oval, 'x')).toBeCloseTo(300 * 0.85, -1);
    expect(span(small.eyes[0], 'x')).toBeCloseTo(60 * 0.85, 0);
    // The chin stays about where it was.
    expect(Math.abs(small.oval[18].y - 700)).toBeLessThan(10);
  });

  it('leaves the parts it is not about as they are', () => {
    const ALONE: Partial<Record<keyof FaceShape, readonly string[]>> = {
      eyeSize: ['left', 'right'],
      eyeHeight: ['left', 'right'],
      eyeWidth: ['left', 'right'],
      eyeTilt: ['left', 'right'],
      eyeDistance: ['left', 'right', 'brows'],
      noseHeight: ['nostrils'],
      noseWidth: ['nostrils'],
      smile: ['lips'],
      upperLip: ['lips'],
      lowerLip: ['lips'],
      mouthWidth: ['lips'],
      mouthHeight: ['lips'],
      forehead: ['outline', 'brows'],
      chin: ['outline'],
    };
    for (const [setting, of] of Object.entries(ALONE)) {
      for (const n of [-100, 100]) {
        for (const [part, far] of Object.entries(moves({ [setting]: n }))) {
          if (!of.includes(part)) {
            expect(far, `${setting} ${n}: ${part}`).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('never folds the picture, and is followed back to where it came from', () => {
    // A plain run of numbers, the same each time.
    let seed = 7;
    const next = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const names = Object.keys(PLAIN_FACE).filter(
      (key) => key !== 'eyesApart',
    ) as Exclude<keyof FaceShape, 'eyesApart'>[];
    let least = Number.POSITIVE_INFINITY;
    let worst = 0;
    for (let round = 0; round < 120; round++) {
      const shape: FaceShape = { ...PLAIN_FACE, eyesApart: round % 2 > 0 };
      for (const name of names) {
        // Often as far as it goes.
        const n = next() * 2 - 1;
        shape[name] = 100 * (round % 3 ? Math.sign(n) : n);
      }
      const points = seenFace({
        aside: 45 * (2 * next() - 1),
        nod: 25 * (2 * next() - 1),
        tilt: 360 * next(),
      });
      const { goes, shows } = mapped(shape, points);
      const h = 0.5;
      for (let y = 100; y < 900; y += 17) {
        for (let x = 100; x < 900; x += 17) {
          const [p, across, down] = [
            { x, y },
            { x: x + h, y },
            { x, y: y + h },
          ].map(goes);
          const area =
            ((across.x - p.x) * (down.y - p.y) -
              (across.y - p.y) * (down.x - p.x)) /
            (h * h);
          least = Math.min(least, area);
          const from = shows(p);
          worst = Math.max(worst, Math.hypot(from.x - x, from.y - y));
        }
      }
    }
    expect(least).toBeGreaterThan(0.05);
    expect(worst).toBeLessThan(0.1);
  });

  it('moves nothing past its bounds', () => {
    for (const shape of [{ head: 100 }, { width: 100, chin: 100 }]) {
      const { goes, round } = mapped(shape);
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const x = round.left + (round.right - round.left) * t;
        const y = round.top + (round.bottom - round.top) * t;
        for (const p of [
          { x, y: round.top },
          { x, y: round.bottom },
          { x: round.left, y },
          { x: round.right, y },
        ]) {
          expect(goes(p)).toEqual(p);
        }
      }
    }
  });

  it('bends the same in a preview and at full size, and in a turned picture', () => {
    const shape = { width: -40, eyeSize: 30, smile: 50, noseWidth: -40 };
    const small = mapped(shape);
    const full = mapped(shape, FACE, 4 * SIDE);
    const aside = mapped(shape, turned(90));
    for (const [x, y] of [
      [620, 600],
      [450, 440],
      [520, 530],
    ]) {
      const a = small.shows({ x, y });
      const b = full.shows({ x: 4 * x, y: 4 * y });
      expect(b.x / 4).toBeCloseTo(a.x, 2);
      expect(b.y / 4).toBeCloseTo(a.y, 2);
      const c = aside.shows({ x: 500 - (y - 500), y: 500 + (x - 500) });
      expect(500 + (c.y - 500)).toBeCloseTo(a.x, 2);
      expect(500 - (c.x - 500)).toBeCloseTo(a.y, 2);
    }
  });
});
