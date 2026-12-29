import { msg } from '@photo/editor';
import { type Turn, turnedBy } from '@photo/engine';

const FRONT: Turn = { x: 0, y: 0, z: 0 };
/** How far a corner is tipped to see three sides alike. */
const TIPPED = 35.264;
/** Turned aside, then tipped to be seen from above. */
const cornerOf = (aside: number) =>
  turnedBy(turnedBy(FRONT, [0, 1, 0], aside), [1, 0, 0], -TIPPED);

/** Ready ways to see an object from. */
export const DIRECTIONS: readonly { name: string; turn: Turn }[] = [
  { name: msg('From the front'), turn: FRONT },
  { name: msg('A little aside'), turn: { x: -18, y: -26, z: 8 } },
  { name: msg('From the left'), turn: { x: 0, y: 60, z: 0 } },
  { name: msg('From the right'), turn: { x: 0, y: -60, z: 0 } },
  { name: msg('From above'), turn: { x: -60, y: 0, z: 0 } },
  { name: msg('From below'), turn: { x: 60, y: 0, z: 0 } },
  { name: msg('Left corner'), turn: cornerOf(45) },
  { name: msg('Right corner'), turn: cornerOf(-45) },
];

const NEAR = 0.15;
export const sameTurn = (a: Turn, b: Turn) =>
  Math.abs(a.x - b.x) < NEAR &&
  Math.abs(a.y - b.y) < NEAR &&
  Math.abs(a.z - b.z) < NEAR;
