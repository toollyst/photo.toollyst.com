import {
  type FormValues,
  type Gathered,
  KEYSTONE,
  keptOf,
  type LensSettings,
  type Size,
  type Straightening,
  type Stroke,
  standLike,
  turnedApart,
} from '@photo/engine';
import { onItsSide, takenPoint } from '../canvas/turn';
import type { PhotoDocument } from '../document';
import {
  groundOf,
  type LensGround,
  type Perspective,
  toSeen,
  written,
} from './lens-stand';
import { LENS_TOOL } from './photo-side';

/*
 * What straightens a photo by itself, as the sliders of its own Lens
 * correction (or of `lens`, another): the three buttons, by what `gather`
 * found in `wallsDocument`'s picture, each writing all three anew; and the
 * turn alone, by how `lensLevelDocument`'s picture leans.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/**
 * `vertical` stands walls up and lays nothing level; `full` does both, all
 * the way; `auto` as much of it as leaves enough of the photo.
 */
export type StandBy = 'auto' | 'full' | 'vertical';

/** All that can be asked of a Lens correction: those, or its turn alone made level. */
export type LensBy = StandBy | 'level';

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

/** What the lens itself bends is undone in the pictures things are found in. */
const unbent = (settings: LensSettings): LensSettings => ({
  ...settings,
  profile: null,
  distortion: 0,
  projection: 0,
});

/** Whether a photo would look any other with a perspective: an old Upright, measured as it is drawn, is nowhere in the sliders. */
function looksOther(
  { step, settings, size }: LensGround,
  perspective: Perspective,
): boolean {
  if (step?.enabled && (step.values.upright ?? 'off') !== 'off') return true;
  const plain = unbent(settings);
  return turnedApart(size, plain, { ...plain, ...perspective }) > SAME;
}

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
  lens?: string,
): Stood | null {
  const ground = groundOf(photo, source, lens);
  if (!ground) return null;
  const { settings, size, turn } = ground;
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

  const plain = unbent(settings);
  const upTo = made.kh ? 'both' : side ? 'horizontal' : 'vertical';
  const perspective = written(
    standLike(made, picture, size, plain, toSeen(ground), upTo),
  );
  const changes = looksOther(ground, perspective);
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

/**
 * The turn alone that makes level what leans by `lean` degrees (clockwise)
 * in `lensLevelDocument`'s picture, whatever the photo is straightened by
 * after its lens; the keystones and the lines drawn stay.
 */
export function levelByLens(
  photo: Steps,
  lean: number,
  source: Size,
  lens?: string,
): Stood | null {
  const ground = groundOf(photo, source, lens);
  if (!ground) return null;
  const { step, settings, turn } = ground;
  // In a mirror it turns the other way.
  const way = turn.flipH === turn.flipV ? 1 : -1;
  const perspective = written(
    {
      rotate: -way * (lean + turn.angle),
      vertical: settings.vertical,
      horizontal: settings.horizontal,
    },
    (step?.values.guides ?? []) as Stroke[],
  );
  const changes = looksOther(ground, perspective);
  return { perspective, changes, said: changes ? null : 'straight' };
}

const ASKS: Partial<Record<string, LensBy>> = {
  auto: 'auto',
  level: 'level',
  vertical: 'vertical',
  full: 'full',
};

/**
 * What a step is asked to find by an `upright` it is given: found once and
 * written as its sliders, it is never on. Null when nothing is: off, guided
 * (by the lines drawn), or no Lens correction.
 */
export const uprightAsked = (
  toolId: string,
  upright: unknown,
): LensBy | null =>
  toolId === LENS_TOOL ? (ASKS[String(upright)] ?? null) : null;

/** The values of a new Lens correction that has a perspective found for it; its empty edges are hidden unless it says. */
export const stoodValues = (
  rest: FormValues,
  { perspective: { rotate, vertical, horizontal } }: Stood,
): FormValues => ({
  constrain: true,
  ...rest,
  rotate,
  vertical,
  horizontal,
});
