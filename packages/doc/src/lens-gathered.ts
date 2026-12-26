import {
  type Gathered,
  KEYSTONE,
  keptOf,
  type Size,
  type Straightening,
  standLike,
  turnedApart,
} from '@photo/engine';

import type { PhotoDocument } from './document';
import { groundOf, type Perspective, toSeen, written } from './lens-stand';
import { onItsSide, takenPoint } from './turn';

/*
 * The three buttons that straighten a photo's perspective by themselves:
 * what `gather` found in `wallsDocument`'s picture, as the sliders of the
 * photo's own Lens correction. Each writes all three anew.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/**
 * `vertical` stands walls up and lays nothing level; `full` does both, all
 * the way; `auto` as much of it as leaves enough of the photo.
 */
export type StandBy = 'auto' | 'full' | 'vertical';

/** What there is to say of a perspective that was found. */
export type StandSaid =
  /** The photo is straight as it is. */
  | 'straight'
  /** Only what is upright: nothing says how to lay it level, or too much would be lost. */
  | 'uprights'
  /** Not all the way: too much would be lost, or the sliders end. */
  | 'part';

export type Stood = {
  perspective: Perspective;
  /** Whether the photo would look any other with it. */
  changes: boolean;
  said: StandSaid | null;
};

/**
 * The least `auto` leaves of a photo, as a share of what turning it as much
 * leaves (docs/build/items/S-27.md): a photo wider than high stands up by a
 * vertical keystone of 72 yet, one higher than wide by 48.
 */
const KEEPS = 0.7;
/** Two pictures whose lines lie this near alike are the same to look at, in degrees. */
const SAME = 0.15;

/** The most of `kv` that is `fine`: the middle of the photo stays as upright. */
function lessUpright(
  whole: Straightening,
  fine: (less: Straightening) => boolean,
): Straightening {
  let [low, high] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const share = (low + high) / 2;
    if (fine({ ...whole, kv: whole.kv * share })) low = share;
    else high = share;
  }
  return { ...whole, kv: whole.kv * low };
}

/** The perspective that one of the buttons writes for what was found in a photo; null when it can't be placed under what is done after the lens (`canStand`). */
export function standByGathered(
  photo: Steps,
  { upright, full }: Exclude<Gathered, { why: unknown }>,
  by: StandBy,
  source: Size,
): Stood | null {
  const ground = groundOf(photo, source);
  if (!ground) return null;
  const { step, settings, size, turn } = ground;
  const side = onItsSide(turn);
  const picture = {
    size: side ? { width: size.height, height: size.width } : size,
    taken: (at: { x: number; y: number }) => takenPoint(turn, at),
  };
  const keeps = (made: Straightening) =>
    keptOf(picture.size, made) >=
    KEEPS * keptOf(picture.size, { ...made, kv: 0, kh: 0 });

  const level = by === 'vertical' ? null : full;
  let made = level ?? upright;
  if (by === 'auto' && !keeps(made)) made = upright;
  let part = false;
  if (by === 'auto' && !keeps(made)) {
    made = lessUpright(made, keeps);
    part = true;
  }
  const reached = (keystone: number) =>
    Math.max(-KEYSTONE, Math.min(KEYSTONE, keystone));
  if (reached(made.kv) !== made.kv || reached(made.kh) !== made.kh) {
    made = { ...made, kv: reached(made.kv), kh: reached(made.kh) };
    part = true;
  }

  // What the lens itself bends is undone in the picture it was found in.
  const plain = { ...settings, profile: null, distortion: 0 };
  const upTo = made.kh ? 'both' : side ? 'horizontal' : 'vertical';
  const perspective = written(
    standLike(made, picture, size, plain, toSeen(ground), upTo),
  );
  const measured = (step?.values.upright ?? 'off') !== 'off';
  const changes =
    (measured && !!step?.enabled) ||
    turnedApart(size, plain, { ...plain, ...perspective }) > SAME;
  const none = !made.turn && !made.kv && !made.kh;
  // With no way to lie level found, or one that was dropped.
  const only = by !== 'vertical' && made === upright && level !== upright;
  const said = part
    ? 'part'
    : only && !none
      ? 'uprights'
      : changes
        ? null
        : 'straight';
  return { perspective, changes, said };
}
