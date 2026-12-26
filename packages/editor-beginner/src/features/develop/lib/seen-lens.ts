import {
  type PerspectiveSliders,
  type PhotoDocument,
  type Step,
  seenSliders,
  TURN_TOOL,
  takenSliders,
} from '@photo/doc';

type Values = Readonly<Record<string, unknown>>;
type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

const LEANING = [
  'rotate',
  'vertical',
  'horizontal',
  'aspect',
  'offsetX',
  'offsetY',
] as const satisfies (keyof PerspectiveSliders)[];

const slidersIn = (values: Values): PerspectiveSliders => ({
  rotate: Number(values.rotate ?? 0),
  vertical: Number(values.vertical ?? 0),
  horizontal: Number(values.horizontal ?? 0),
  aspect: Number(values.aspect ?? 0),
  offsetX: Number(values.offsetX ?? 0),
  offsetY: Number(values.offsetY ?? 0),
});

const known = new WeakMap<Values, { turn: Step | undefined; seen: Values }>();

/**
 * The lens's values with its perspective the way the photo is seen, so
 * Vertical is up and down on a photo turned on its side too. The same ones
 * for the same lens and turn.
 */
export function seenLens(photo: Steps, values: Values): Values {
  const turn = photo.steps.find(({ toolId }) => toolId === TURN_TOOL);
  const had = known.get(values);
  if (had?.turn === turn && had) return had.seen;
  const seen = { ...values, ...seenSliders(photo, slidersIn(values)) };
  known.set(values, { turn, seen });
  return seen;
}

/** What to write on the lens for one of those moved as it is seen: only what changes. */
export function takenLens(
  photo: Steps,
  values: Values,
  key: string,
  value: unknown,
): Values {
  const now = slidersIn(values);
  const next = takenSliders(photo, {
    ...seenSliders(photo, now),
    [key]: Number(value),
  });
  return Object.fromEntries(
    LEANING.filter((each) => next[each] !== now[each]).map((each) => [
      each,
      next[each],
    ]),
  );
}
