import { rotationOf } from './draw';

/*
 * Turning a 3D object by hand: what its three angles become as it is
 * turned about a line of the screen, whichever way it is turned already.
 * Pure.
 */

/** Turns about X, Y and Z, in degrees, in that order. */
export type Turn = { x: number; y: number; z: number };

const DEGREES = 180 / Math.PI;

/** The angles of a rotation (nine numbers, rows). */
function turnOf(m: readonly number[]): Turn {
  const flat = Math.hypot(m[0], m[3]);
  const y = Math.atan2(-m[6], flat);
  // Edge on: X and Z turn about the same line; all of it is said by X.
  if (flat < 1e-6) {
    return { x: Math.atan2(-m[5], m[4]) * DEGREES, y: y * DEGREES, z: 0 };
  }
  return {
    x: Math.atan2(m[7], m[8]) * DEGREES,
    y: y * DEGREES,
    z: Math.atan2(m[3], m[0]) * DEGREES,
  };
}

const tidy = (angle: number) => {
  const round = Math.round(angle * 10) / 10;
  return round === 0 ? 0 : round;
};

/**
 * A turn turned further: about the screen's line `axis` (x right, y down, z
 * toward the eye) by `degrees`, to a tenth of one.
 */
export function turnedBy(
  turn: Turn,
  axis: readonly [number, number, number],
  degrees: number,
): Turn {
  const long = Math.hypot(...axis);
  if (!long || !degrees) return turn;
  const [x, y, z] = axis.map((each) => each / long);
  const c = Math.cos(degrees / DEGREES);
  const s = Math.sin(degrees / DEGREES);
  const t = 1 - c;
  const by = [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
  const m = rotationOf(turn.x, turn.y, turn.z);
  const made = Array.from({ length: 9 }, (_, i) => {
    const row = Math.floor(i / 3) * 3;
    const column = i % 3;
    return (
      by[row] * m[column] +
      by[row + 1] * m[column + 3] +
      by[row + 2] * m[column + 6]
    );
  });
  const to = turnOf(made);
  return { x: tidy(to.x), y: tidy(to.y), z: tidy(to.z) };
}

/** The sides of a cube as seen turned, back to front out: each its four corners (0–1 across from the middle) and how much it faces the eye. */
export function cubeSeen(turn: Turn): {
  side: 'front' | 'other';
  points: { x: number; y: number }[];
  faces: number;
}[] {
  const m = rotationOf(turn.x, turn.y, turn.z);
  const put = ([x, y, z]: readonly number[]) => ({
    x: (m[0] * x + m[1] * y + m[2] * z) / Math.sqrt(3),
    y: (m[3] * x + m[4] * y + m[5] * z) / Math.sqrt(3),
  });
  const sides = [0, 1, 2].flatMap((axis) =>
    [1, -1].map((way) => {
      const at = (u: number, v: number) => {
        const point = [0, 0, 0];
        point[axis] = way;
        point[(axis + 1) % 3] = u;
        point[(axis + 2) % 3] = v;
        return put(point);
      };
      return {
        side: axis === 2 && way === 1 ? ('front' as const) : ('other' as const),
        points: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)],
        faces: m[6 + axis] * way,
      };
    }),
  );
  return sides.filter(({ faces }) => faces > 1e-6);
}
