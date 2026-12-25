import type { Size } from '@photo/engine';

/*
 * Where a zone, a way or a turn a layer holds lies on the picture as it is
 * shown, and back: what a place under the pointer makes of its values. In
 * CSS pixels of the picture's box, which has the picture's shape, so a share
 * of its shorter side is that share of the picture's. The sums are the
 * masks' own (`filters/blur-gallery.ts`). Pure.
 */

export type Pixels = { x: number; y: number };

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (radians: number) => (radians * 180) / Math.PI;

/** Degrees as turns are kept: over −180 to 180. */
export const within180 = (angle: number) => {
  const left = ((angle % 360) + 360) % 360;
  return left > 180 ? left - 360 : left;
};

/** To a hundredth: under a pixel of a 24 MP photo zoomed in, and a number a person can read. */
export const hundredths = (value: number) => Math.round(value * 100) / 100;

const shortOf = ({ width, height }: Size) => Math.min(width, height);
/** Pixels as a share of the shorter side, %. */
export const shareOf = (pixels: number, box: Size) =>
  (pixels / shortOf(box)) * 100;
export const pixelsOf = (share: number, box: Size) =>
  (share / 100) * shortOf(box);

/** A sharp zone as a layer holds it: its middle 0–1 of the picture, lengths in % of its shorter side. */
export type Zone = Pixels & {
  angle: number;
  sharp: number;
  fade: number;
  /** An ellipse this many times (%) as wide as tall; a band without. */
  stretch?: number;
};

/** Along (`u`) and across (`v`) something turned `angle` degrees, as the canvas turns. */
export const axesOf = (angle: number) => {
  const [cos, sin] = [Math.cos(radians(angle)), Math.sin(radians(angle))];
  return { u: { x: cos, y: sin }, v: { x: -sin, y: cos } };
};

const wideOf = ({ stretch = 100 }: Pick<Zone, 'stretch'>) =>
  Math.sqrt(Math.max(1, stretch) / 100);

/** Where an ellipse's edge is along and across its own turn, `reach` its zone's radius. */
export const radiiOf = (zone: Zone, reach: number) => ({
  along: reach * wideOf(zone),
  across: reach / wideOf(zone),
});

/** How far a place, seen from the zone's middle, is from it as the zone counts: across a band, or in the ellipse's own measure. */
export function farOf(zone: Zone, from: Pixels): number {
  const { u, v } = axesOf(zone.angle);
  const across = from.x * v.x + from.y * v.y;
  if (zone.stretch === undefined) return Math.abs(across);
  const along = from.x * u.x + from.y * u.y;
  const wide = wideOf(zone);
  return Math.hypot(along / wide, across * wide);
}

/**
 * The ellipse with one of its two radii (pixels) `to` long and the other as
 * it is: its zone and its shape. Past the shapes there are, the other goes
 * with it.
 */
export function withRadius(
  zone: Zone,
  which: 'along' | 'across',
  to: number,
  box: Size,
): Pick<Zone, 'sharp'> & { stretch: number } {
  const now = radiiOf(zone, pixelsOf(zone.sharp, box));
  const least = 1e-3;
  const next = { ...now, [which]: Math.max(least, to) };
  const other = which === 'along' ? 'across' : 'along';
  // From nothing it has no shape but the one it had.
  const stretch =
    next[other] < least
      ? (zone.stretch ?? 100)
      : Math.min(400, Math.max(25, (100 * next.along) / next.across));
  const wide = wideOf({ stretch });
  const reach = which === 'along' ? next.along / wide : next.across * wide;
  return { sharp: shareOf(reach, box), stretch };
}

/** The way a place lies, seen from another, in degrees as the canvas turns. */
export const wayTo = ({ x, y }: Pixels) => degrees(Math.atan2(y, x));

/** An arrow's end, seen from its middle: `length` (% of the shorter side) in all, its way counterclockwise from the right. */
export const arrowEnd = (angle: number, length: number, box: Size): Pixels => {
  const half = pixelsOf(length, box) / 2;
  return {
    x: Math.cos(radians(angle)) * half,
    y: -Math.sin(radians(angle)) * half,
  };
};

/** The way and the length of an arrow with its end there. */
export const arrowTo = (end: Pixels, box: Size) => ({
  angle: within180(-wayTo(end)),
  length: shareOf(Math.hypot(end.x, end.y) * 2, box),
});

/**
 * How far an arrow reaches from its middle, its grip pulled `to` far from
 * there. A short one's grip stands `off` from the middle, past its end:
 * from there the end catches up, and is under the grip from twice `off` on.
 * `was`: how far it reached as it was taken.
 */
export function reachOf(to: number, was: number, off: number): number {
  if (was >= off || to >= 2 * off) return to;
  return to <= off
    ? (was * to) / off
    : was + ((to - off) * (2 * off - was)) / off;
}

/**
 * The turn, in all, whose arc ends the way a place lies: evenly to both
 * sides of up. Past all the way round it is that, short of any it is `least`.
 */
export function turnTo(from: Pixels, least = 1): number {
  const past = ((wayTo(from) + 90 + 360) % 360) * 2;
  if (past <= 360) return Math.max(least, past);
  return past > 540 ? least : 360;
}

/** Where on a circle of `radius` round a middle `share` (0–1) of a turn from up, clockwise, ends. */
export const onCircle = (share: number, radius: number): Pixels => ({
  x: Math.sin(share * 2 * Math.PI) * radius,
  y: -Math.cos(share * 2 * Math.PI) * radius,
});

/** An arc of a circle about 0, 0 from one share of a turn to another, both clockwise from up, as a path. */
export function arcPath(from: number, to: number, radius: number): string {
  const share = Math.min(1, to - from);
  const at = (part: number) => {
    const { x, y } = onCircle(part, radius);
    return `${x} ${y}`;
  };
  // In halves: an arc all the way round starts where it ends.
  const half = from + share / 2;
  return `M ${at(from)} A ${radius} ${radius} 0 0 1 ${at(half)} A ${radius} ${radius} 0 0 1 ${at(from + share)}`;
}

/** What of a pin's ring a place says, seen from the pin: 0–100, clockwise from up. Over the top it stays at the end it was near, `was`. */
export function ringTo(from: Pixels, was: number): number {
  const at = ((wayTo(from) + 90 + 360) % 360) / 3.6;
  if (Math.abs(at - was) <= 50) return at;
  return was > 50 ? 100 : 0;
}

/** How near the stage's edge what is past it stands (CSS px): as much of it as a finger takes. */
const MARGIN = 22;

/** The nearest place in a room (pixels of the picture's box) with `margin` round it. */
export const heldIn = (
  { x, y }: Pixels,
  room: { left: number; top: number; right: number; bottom: number } | null,
  margin = MARGIN,
): Pixels => {
  if (!room) return { x, y };
  const keep = (at: number, from: number, to: number) =>
    to - from < 2 * margin
      ? (from + to) / 2
      : Math.min(to - margin, Math.max(from + margin, at));
  return {
    x: keep(x, room.left, room.right),
    y: keep(y, room.top, room.bottom),
  };
};
