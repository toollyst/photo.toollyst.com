import { inkColors, type SpotInks, type SpotMark } from '../../color/spots';
import type { LayerData } from '../../core/types';
import type { StepJob } from '../protocol';

/*
 * A photo's steps with what stands for an ink (`color/spots.ts`) drawn as
 * white or as a gray, to tell the ink in what they draw: two pictures of
 * each ink, one of everything else. Pure.
 */

type Item = Record<string, unknown>;

/** Something of lists and settings; pixels and files are left as they are. */
const isPlain = (value: unknown): value is Item | unknown[] =>
  Array.isArray(value) ||
  (typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype);

/** `value` with each color in it as `to` says; itself when none is. */
function recolored<T>(value: T, to: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') {
    return (to.get(value.toLowerCase()) ?? value) as T;
  }
  if (!isPlain(value)) return value;
  if (Array.isArray(value)) {
    const next = value.map((each) => recolored(each, to));
    return next.some((each, i) => each !== value[i]) ? (next as T) : value;
  }
  let next: Item | null = null;
  for (const [key, each] of Object.entries(value)) {
    const made = recolored(each, to);
    if (made === each) continue;
    next ??= { ...value };
    next[key] = made;
  }
  return (next as T) ?? value;
}

/** Whether the value holds one of `colors`. */
const holds = (value: unknown, colors: ReadonlySet<string>): boolean =>
  typeof value === 'string'
    ? colors.has(value.toLowerCase())
    : isPlain(value) &&
      Object.values(value).some((each) => holds(each, colors));

/** The colors that stand for what `is` says. */
const colorsOf = ({ marks }: SpotInks, is: (mark: SpotMark) => boolean) =>
  new Set(Object.keys(marks).filter((color) => is(marks[color])));

/** The inks that steps are drawn with. */
export const inksIn = (jobs: readonly StepJob[], spots: SpotInks): number[] =>
  spots.inks.flatMap((_, ink) => {
    const colors = colorsOf(spots, (mark) => mark.ink === ink);
    return jobs.some((job) => job.enabled && holds(job.layers, colors))
      ? [ink]
      : [];
  });

/** A step's layers laid over what is under them: nothing of them there when they are all ink, else what they darken. */
const laidOver = (layers: readonly LayerData[], isAll: boolean) =>
  layers.map((layer) =>
    layer.kind === 'board'
      ? layer
      : {
          ...layer,
          props: {
            ...layer.props,
            ...(isAll ? { opacity: 0 } : { blend: 'multiply' }),
          },
        },
  );

/**
 * The steps with every ink white. For one `ink`, what is laid over others
 * of it stands as anything does; the others' is not there, as all that is
 * laid over isn't in the picture of the press's own four (`ink` null).
 * With `gray`, the ink as the gray of its tint.
 */
export function inkJobs(
  jobs: readonly StepJob[],
  spots: SpotInks,
  ink: number | null,
  gray = false,
): StepJob[] {
  const colors = inkColors(spots, gray ? ink : null);
  const own = colorsOf(spots, (mark) => mark.ink === ink);
  const over = colorsOf(spots, (mark) => !!mark.over && mark.ink !== ink);
  return jobs.map((job) => {
    const made = recolored(job, colors);
    if (!over.size || !holds(job.layers, over) || holds(job.layers, own)) {
      return made;
    }
    return {
      ...made,
      layers: laidOver(made.layers, spots.over?.includes(job.id) ?? false),
    };
  });
}
