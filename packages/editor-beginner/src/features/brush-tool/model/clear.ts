import { isHeld, paintedOn, selectedThing } from '@photo/doc';
import { coverOf, type Photo } from '@photo/editor';
import {
  type Area,
  type Cover,
  type FormValues,
  type Stroke,
  sameData,
} from '@photo/engine';

/*
 * Paint on a layer whose clear parts are locked: on the screen too it is
 * only where that layer has something, from the first of it that shows.
 */

type Known = {
  id: string;
  /** What says where it is drawn: its values but for the strokes that cover no more of it. */
  drawn: FormValues;
  selected: Area | null;
  cover: Promise<Cover | null>;
  now?: Cover | null;
};
const known = new Map<string, Known>();

const drawnBy = (values: FormValues): FormValues =>
  Array.isArray(values.strokes)
    ? {
        ...values,
        strokes: (values.strokes as Stroke[]).filter(({ onPaint }) => !onPaint),
      }
    : values;

/** Where the next stroke may show: null anywhere; else what is covered, at once when it is known. */
export function paintableNow(
  photo: Photo,
  selected: Area | null,
): Known | null {
  const step = paintedOn(photo) ?? selectedThing(photo);
  if (!step || !isHeld(photo, step, 'clear')) return null;
  const drawn = drawnBy(step.values);
  const before = known.get(photo.id);
  if (
    before &&
    before.id === step.id &&
    before.selected === selected &&
    sameData(before.drawn, drawn)
  ) {
    return before;
  }
  const made: Known = {
    id: step.id,
    drawn,
    selected,
    cover: coverOf(photo.id, {
      parts: [
        { op: 'add', shape: { kind: 'layer', id: step.id } },
        ...(selected
          ? [{ op: 'intersect', shape: { kind: 'area', area: selected } }]
          : []),
      ],
      feather: 0,
      invert: false,
    } as Area),
  };
  known.set(photo.id, made);
  made.cover.then(
    (cover) => {
      made.now = cover;
    },
    () => {
      if (known.get(photo.id) === made) known.delete(photo.id);
    },
  );
  return made;
}
